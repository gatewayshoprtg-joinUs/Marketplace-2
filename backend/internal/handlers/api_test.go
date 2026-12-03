package handlers_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"pasarlokal-api/internal/config"
	"pasarlokal-api/internal/handlers"
	"pasarlokal-api/internal/middleware"
	"pasarlokal-api/internal/models"
	"pasarlokal-api/internal/repository"
	"pasarlokal-api/internal/routing"
)

// mockStore mensimulasikan perilaku database PostgreSQL di memori untuk pengujian unit handler & transaksi.
type mockStore struct {
	mu           sync.Mutex
	failDB       bool
	settings     models.StoreSettings
	categories   map[uuid.UUID]models.Category
	products     map[uuid.UUID]models.Product
	profiles     map[uuid.UUID]models.Profile
	addresses    map[uuid.UUID]models.Address
	orders       map[uuid.UUID]models.Order
	reviews      map[string]models.ProductReview
}

func newMockStore() *mockStore {
	lat := -7.7956
	lng := 110.3695
	catID := uuid.New()
	prodID := uuid.New()
	return &mockStore{
		settings: models.StoreSettings{
			StoreName:              "Pasar Lokal",
			LogoText:               "Pasar Lokal",
			PrimaryColor:           "#EA580C",
			Latitude:               &lat,
			Longitude:              &lng,
			ServiceRadiusKm:        15,
			BaseShippingFeeIDR:     5000,
			PerKmFeeIDR:            2000,
			RoundUpKm:              true,
			ProvisionalShippingIDR: 0,
		},
		categories: map[uuid.UUID]models.Category{
			catID: {ID: catID, Name: "Bahan Pokok", Slug: "bahan-pokok", IsActive: true},
		},
		products: map[uuid.UUID]models.Product{
			prodID: {
				ID:         prodID,
				CategoryID: &catID,
				Name:       "Beras Pandan Wangi 5kg",
				Slug:       "beras-pandan-wangi-5kg",
				PriceIDR:   72000,
				Stock:      5,
				Unit:       "karung",
				IsActive:   true,
			},
		},
		profiles:  make(map[uuid.UUID]models.Profile),
		addresses: make(map[uuid.UUID]models.Address),
		orders:    make(map[uuid.UUID]models.Order),
		reviews:   make(map[string]models.ProductReview),
	}
}

func (m *mockStore) Ping(_ context.Context) error {
	if m.failDB {
		return errors.New("FATAL: password authentication failed for user postgres://secret:pass@db.internal")
	}
	return nil
}

func (m *mockStore) GetStoreSettings(_ context.Context) (models.StoreSettings, error) {
	if m.failDB {
		return models.StoreSettings{}, errors.New("SQL error: SELECT * FROM store_settings password=secret")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.settings, nil
}

func (m *mockStore) UpdateStoreSettings(_ context.Context, s models.StoreSettings) (models.StoreSettings, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.settings = s
	return s, nil
}

func (m *mockStore) ListCategories(_ context.Context, includeInactive bool) ([]models.Category, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []models.Category
	for _, c := range m.categories {
		if includeInactive || c.IsActive {
			out = append(out, c)
		}
	}
	return out, nil
}

func (m *mockStore) CreateCategory(_ context.Context, c models.Category) (models.Category, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c.ID = uuid.New()
	m.categories[c.ID] = c
	return c, nil
}

func (m *mockStore) UpdateCategory(_ context.Context, c models.Category) (models.Category, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.categories[c.ID]; !ok {
		return c, repository.ErrNotFound
	}
	m.categories[c.ID] = c
	return c, nil
}

func (m *mockStore) DeleteCategory(_ context.Context, id uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.categories[id]; !ok {
		return repository.ErrNotFound
	}
	delete(m.categories, id)
	return nil
}

func (m *mockStore) enrichProductStatsLocked(p models.Product) models.Product {
	var revSum, revCount int
	for _, r := range m.reviews {
		if r.ProductID == p.ID {
			revSum += r.Rating
			revCount++
		}
	}
	p.ReviewCount = revCount
	if revCount > 0 {
		avg := float64(revSum) / float64(revCount)
		p.AvgRating = float64(int(avg*10+0.5)) / 10
	}
	var sold int
	for _, o := range m.orders {
		if o.Status == models.OrderStatusSelesai {
			for _, it := range o.Items {
				if it.ProductID == p.ID {
					sold += it.Quantity
				}
			}
		}
	}
	p.SoldCount = sold
	return p
}

func (m *mockStore) ListProducts(_ context.Context, categorySlug, venueSlug, search string, includeInactive bool, limit, offset int) ([]models.Product, error) {
	if m.failDB {
		return nil, errors.New("pq: SELECT * FROM products WHERE secret_col = 'x'")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	catSlugByID := make(map[uuid.UUID]string, len(m.categories))
	for id, c := range m.categories {
		catSlugByID[id] = c.Slug
	}
	var out []models.Product
	q := strings.ToLower(strings.TrimSpace(search))
	for _, p := range m.products {
		if !includeInactive && (!p.IsActive || p.Stock <= 0) {
			continue
		}
		if categorySlug != "" {
			if p.CategoryID == nil || !strings.EqualFold(catSlugByID[*p.CategoryID], categorySlug) {
				continue
			}
		}
		if venueSlug != "" && !strings.EqualFold(p.VenueSlug, venueSlug) {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(p.Name), q) && !strings.Contains(strings.ToLower(p.Description), q) {
			continue
		}
		out = append(out, m.enrichProductStatsLocked(p))
	}
	if offset > 0 {
		if offset >= len(out) {
			return []models.Product{}, nil
		}
		out = out[offset:]
	}
	if limit > 0 && limit < len(out) {
		out = out[:limit]
	}
	return out, nil
}

func (m *mockStore) GetProductByID(_ context.Context, id uuid.UUID, includeInactive bool) (models.Product, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.products[id]
	if !ok || (!includeInactive && !p.IsActive) {
		return models.Product{}, repository.ErrNotFound
	}
	return m.enrichProductStatsLocked(p), nil
}

func (m *mockStore) CreateProduct(_ context.Context, p models.Product) (models.Product, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p.ID = uuid.New()
	m.products[p.ID] = p
	return p, nil
}

func (m *mockStore) UpdateProduct(_ context.Context, p models.Product) (models.Product, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.products[p.ID]; !ok {
		return p, repository.ErrNotFound
	}
	m.products[p.ID] = p
	return p, nil
}

func (m *mockStore) DeleteProduct(_ context.Context, id uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.products[id]; !ok {
		return repository.ErrNotFound
	}
	delete(m.products, id)
	return nil
}

func (m *mockStore) UpsertProfile(_ context.Context, id uuid.UUID, email, fullName string, isAdmin bool) (models.Profile, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	role := "buyer"
	if isAdmin {
		role = "admin"
	}
	p := models.Profile{ID: id, Email: email, FullName: fullName, Role: role}
	m.profiles[id] = p
	return p, nil
}

func (m *mockStore) UpdateProfileInfo(_ context.Context, id uuid.UUID, fullName, phone string) (models.Profile, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := m.profiles[id]
	p.FullName = fullName
	p.Phone = phone
	m.profiles[id] = p
	return p, nil
}

func (m *mockStore) DeleteAccountData(_ context.Context, id uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for aid, a := range m.addresses {
		if a.UserID == id {
			delete(m.addresses, aid)
		}
	}
	delete(m.profiles, id)
	return nil
}

func (m *mockStore) ListAddresses(_ context.Context, userID uuid.UUID) ([]models.Address, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []models.Address
	for _, a := range m.addresses {
		if a.UserID == userID {
			out = append(out, a)
		}
	}
	return out, nil
}

func (m *mockStore) CreateAddress(_ context.Context, a models.Address) (models.Address, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	a.ID = uuid.New()
	m.addresses[a.ID] = a
	return a, nil
}

func (m *mockStore) UpdateAddress(_ context.Context, a models.Address) (models.Address, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	old, ok := m.addresses[a.ID]
	if !ok || old.UserID != a.UserID {
		return a, repository.ErrNotFound
	}
	m.addresses[a.ID] = a
	return a, nil
}

func (m *mockStore) DeleteAddress(_ context.Context, userID, addressID uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	old, ok := m.addresses[addressID]
	if !ok || old.UserID != userID {
		return repository.ErrNotFound
	}
	delete(m.addresses, addressID)
	return nil
}

func (m *mockStore) GetProductsForQuote(_ context.Context, items []models.CheckoutItemInput) (int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var sub int64
	for _, it := range items {
		if it.Quantity <= 0 {
			return 0, repository.ErrInsufficientStock
		}
		p, ok := m.products[it.ProductID]
		if !ok || !p.IsActive {
			return 0, repository.ErrNotFound
		}
		unitPrice := p.PriceIDR
		availStock := p.Stock
		if it.VariantID != "" {
			found := false
			for _, v := range p.Variants {
				if v.ID == it.VariantID && v.Active() {
					unitPrice = v.PriceIDR
					availStock = v.Stock
					found = true
					break
				}
			}
			if !found {
				return 0, repository.ErrNotFound
			}
		}
		if availStock < it.Quantity {
			return 0, repository.ErrInsufficientStock
		}
		sub += unitPrice * int64(it.Quantity)
	}
	return sub, nil
}

func (m *mockStore) CreateOrderTx(_ context.Context, req models.CreateOrderRequest, userID uuid.UUID, _ string, routeDistKm *float64, shippingStatus, shippingNote string, shippingFeeIDR int64) (models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var subtotal int64
	var orderItems []models.OrderItem
	for _, it := range req.Items {
		if it.Quantity <= 0 {
			return models.Order{}, repository.ErrInsufficientStock
		}
		p, ok := m.products[it.ProductID]
		if !ok || !p.IsActive {
			return models.Order{}, repository.ErrNotFound
		}
		unitPrice := p.PriceIDR
		unitCost := p.CostPriceIDR
		variantName := ""
		if it.VariantID != "" {
			idx := -1
			for i, v := range p.Variants {
				if v.ID == it.VariantID && v.Active() {
					idx = i
					break
				}
			}
			if idx < 0 {
				return models.Order{}, repository.ErrNotFound
			}
			if p.Variants[idx].Stock < it.Quantity {
				return models.Order{}, repository.ErrInsufficientStock
			}
			p.Variants[idx].Stock -= it.Quantity
			unitPrice = p.Variants[idx].PriceIDR
			unitCost = p.Variants[idx].CostPriceIDR
			variantName = p.Variants[idx].Name
			totalStock := 0
			for _, v := range p.Variants {
				if v.Active() && v.Stock > 0 {
					totalStock += v.Stock
				}
			}
			p.Stock = totalStock
		} else {
			if p.Stock < it.Quantity {
				return models.Order{}, repository.ErrInsufficientStock
			}
			p.Stock -= it.Quantity
		}
		m.products[it.ProductID] = p
		lineSub := unitPrice * int64(it.Quantity)
		subtotal += lineSub
		orderItems = append(orderItems, models.OrderItem{
			ID:                   uuid.New(),
			ProductID:            p.ID,
			VariantID:            it.VariantID,
			VariantNameSnapshot:  variantName,
			ProductNameSnapshot:  p.Name,
			ProductImageSnapshot: p.ImageURL,
			UnitSnapshot:         p.Unit,
			PriceIDRSnapshot:     unitPrice,
			CostPriceIDRSnapshot: unitCost,
			Quantity:             it.Quantity,
			SubtotalIDR:          lineSub,
		})
	}
	ord := models.Order{
		ID:              uuid.New(),
		OrderNumber:     "PL-TEST-001",
		UserID:          userID,
		Status:          models.OrderStatusMenungguKonfirmasi,
		RecipientName:   req.RecipientName,
		RecipientPhone:  req.Phone,
		Province:        req.Province,
		Regency:         req.Regency,
		District:        req.District,
		Village:         req.Village,
		StreetAddress:   req.StreetAddress,
		Landmark:        req.Landmark,
		Latitude:        req.Latitude,
		Longitude:       req.Longitude,
		RouteDistanceKm: routeDistKm,
		ShippingStatus:  shippingStatus,
		ShippingNote:    shippingNote,
		SubtotalIDR:     subtotal,
		ShippingFeeIDR:  shippingFeeIDR,
		TotalCODIDR:     subtotal + shippingFeeIDR,
		CODConfirmed:    true,
		Items:           orderItems,
	}
	m.orders[ord.ID] = ord
	return ord, nil
}

func (m *mockStore) ListBuyerOrders(_ context.Context, userID uuid.UUID) ([]models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []models.Order
	for _, o := range m.orders {
		if o.UserID == userID {
			out = append(out, o)
		}
	}
	return out, nil
}

func (m *mockStore) GetBuyerOrder(_ context.Context, userID, orderID uuid.UUID) (models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	o, ok := m.orders[orderID]
	if !ok || o.UserID != userID {
		return models.Order{}, repository.ErrNotFound
	}
	return o, nil
}

func (m *mockStore) CancelBuyerOrder(_ context.Context, userID uuid.UUID, _ string, orderID uuid.UUID, reason string) (models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	o, ok := m.orders[orderID]
	if !ok || o.UserID != userID {
		return models.Order{}, repository.ErrNotFound
	}
	if !models.BuyerCanCancelStatus[o.Status] {
		return models.Order{}, repository.ErrInvalidTransition
	}
	o.Status = models.OrderStatusDibatalkan
	o.CancelReason = reason
	m.orders[orderID] = o
	return o, nil
}

func (m *mockStore) ListAllOrdersAdmin(_ context.Context, _ string) ([]models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []models.Order
	for _, o := range m.orders {
		out = append(out, o)
	}
	return out, nil
}

func (m *mockStore) GetOrderAdmin(_ context.Context, orderID uuid.UUID) (models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	o, ok := m.orders[orderID]
	if !ok {
		return models.Order{}, repository.ErrNotFound
	}
	return o, nil
}

func (m *mockStore) UpdateOrderShippingAdmin(_ context.Context, orderID uuid.UUID, _ uuid.UUID, _ string, fee int64, note string) (models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	o, ok := m.orders[orderID]
	if !ok {
		return models.Order{}, repository.ErrNotFound
	}
	o.ShippingFeeIDR = fee
	o.TotalCODIDR = o.SubtotalIDR + fee
	o.ShippingStatus = models.ShippingStatusConfirmedByAdmin
	o.ShippingNote = note
	m.orders[orderID] = o
	return o, nil
}

func (m *mockStore) UpdateOrderStatusAdmin(_ context.Context, orderID uuid.UUID, _ uuid.UUID, _, newStatus, _ string) (models.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	o, ok := m.orders[orderID]
	if !ok {
		return models.Order{}, repository.ErrNotFound
	}
	o.Status = newStatus
	m.orders[orderID] = o
	return o, nil
}

func (m *mockStore) GetAdminDashboardSummary(_ context.Context) (models.AdminDashboardSummary, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var sum models.AdminDashboardSummary
	for _, o := range m.orders {
		switch o.Status {
		case models.OrderStatusMenungguKonfirmasi:
			sum.PendingOrdersCount++
			sum.ActiveOrdersCount++
		case models.OrderStatusDikonfirmasi, models.OrderStatusDisiapkan, models.OrderStatusDalamPengantaran:
			sum.ActiveOrdersCount++
		case models.OrderStatusSelesai:
			sum.CompletedSalesIDR += o.TotalCODIDR
			for _, it := range o.Items {
				sum.CompletedProfitIDR += (it.PriceIDRSnapshot - it.CostPriceIDRSnapshot) * int64(it.Quantity)
			}
		}
	}
	for _, p := range m.products {
		if p.IsActive && p.Stock <= 5 {
			sum.LowStockCount++
		}
	}
	return sum, nil
}

func (m *mockStore) ListProductReviews(_ context.Context, productID uuid.UUID) (models.ProductReviewListResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.products[productID]; !ok {
		return models.ProductReviewListResponse{}, repository.ErrNotFound
	}
	res := models.ProductReviewListResponse{
		Summary: models.ProductReviewSummary{
			RatingCounts: map[string]int{"5": 0, "4": 0, "3": 0, "2": 0, "1": 0},
		},
		Items: []models.ProductReview{},
	}
	var sum int
	for _, r := range m.reviews {
		if r.ProductID == productID {
			res.Items = append(res.Items, r)
			sum += r.Rating
			res.Summary.RatingCounts[fmt.Sprintf("%d", r.Rating)]++
		}
	}
	res.Summary.TotalReviews = len(res.Items)
	if res.Summary.TotalReviews > 0 {
		avg := float64(sum) / float64(res.Summary.TotalReviews)
		res.Summary.AverageRating = float64(int(avg*10+0.5)) / 10
	}
	return res, nil
}

func (m *mockStore) hasCompletedProductOrderLocked(userID, productID uuid.UUID) bool {
	for _, o := range m.orders {
		if o.UserID == userID && o.Status == models.OrderStatusSelesai {
			for _, it := range o.Items {
				if it.ProductID == productID {
					return true
				}
			}
		}
	}
	return false
}

func (m *mockStore) GetProductReviewEligibility(_ context.Context, productID, userID uuid.UUID) (models.ReviewEligibilityResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.hasCompletedProductOrderLocked(userID, productID) {
		return models.ReviewEligibilityResponse{
			CanReview:         false,
			HasCompletedOrder: false,
			Reason:            "Testimoni hanya dapat ditulis setelah barang diterima (status Selesai).",
		}, nil
	}
	res := models.ReviewEligibilityResponse{
		CanReview:         true,
		HasCompletedOrder: true,
	}
	key := productID.String() + ":" + userID.String()
	if rev, ok := m.reviews[key]; ok {
		copyRev := rev
		res.ExistingReview = &copyRev
	}
	return res, nil
}

func (m *mockStore) UpsertProductReview(_ context.Context, productID, userID uuid.UUID, rating int, comment string, photos []string, preferredOrderID *uuid.UUID) (models.ProductReview, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.products[productID]; !ok {
		return models.ProductReview{}, false, repository.ErrNotFound
	}
	if !m.hasCompletedProductOrderLocked(userID, productID) {
		return models.ProductReview{}, false, repository.ErrReviewNotEligible
	}
	key := productID.String() + ":" + userID.String()
	if preferredOrderID != nil {
		key += ":" + preferredOrderID.String()
	}
	existing, exists := m.reviews[key]
	name := "Pelanggan Lokal"
	if p, ok := m.profiles[userID]; ok && p.FullName != "" {
		name = p.FullName
	}
	now := time.Now()
	var photoList []string
	if len(photos) > 0 {
		photoList = append([]string{}, photos...)
	}
	rev := models.ProductReview{
		ID:               uuid.New(),
		ProductID:        productID,
		ReviewerName:     name,
		Rating:           rating,
		Comment:          comment,
		Photos:           photoList,
		VerifiedPurchase: true,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	if preferredOrderID != nil {
		rev.OrderID = *preferredOrderID
	}
	if exists {
		rev.ID = existing.ID
		rev.CreatedAt = existing.CreatedAt
	}
	m.reviews[key] = rev
	return rev, !exists, nil
}

type fakeRouteProvider struct {
	configured bool
	distanceKm float64
	err        error
}

func (f *fakeRouteProvider) Name() string       { return "fake_route" }
func (f *fakeRouteProvider) IsConfigured() bool { return f.configured }
func (f *fakeRouteProvider) CalculateRoute(_ context.Context, _, _ routing.Coordinates) (routing.RouteResult, error) {
	if f.err != nil {
		return routing.RouteResult{}, f.err
	}
	return routing.RouteResult{DistanceKm: f.distanceKm, DurationMinutes: 15, ProviderName: "fake"}, nil
}

const testJWTSecret = "test-super-secret-jwt-key-for-unit-tests-only"

func makeJWT(uid uuid.UUID, email string) string {
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":   uid.String(),
		"email": email,
		"exp":   time.Now().Add(time.Hour).Unix(),
	})
	s, _ := tok.SignedString([]byte(testJWTSecret))
	return s
}

func setupTestRouter(store *mockStore, rp routing.RouteDistanceProvider) http.Handler {
	cfg := &config.Config{
		SupabaseJWTSecret: testJWTSecret,
		AdminEmail:        "admin@pasarlokal.id",
	}
	verifier := middleware.NewTokenVerifier(cfg)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	api := handlers.NewAPI(store, rp, logger)

	r := chi.NewRouter()
	r.Get("/api/products", api.ListProducts)
	r.Get("/api/products/{id}/reviews", api.ListProductReviews)
	r.Group(func(authR chi.Router) {
		authR.Use(middleware.RequireAuth(verifier))
		authR.Get("/api/me", api.GetMe)
		authR.Get("/api/addresses", api.ListAddresses)
		authR.Post("/api/addresses", api.CreateAddress)
		authR.Put("/api/addresses/{id}", api.UpdateAddress)
		authR.Delete("/api/addresses/{id}", api.DeleteAddress)
		authR.Post("/api/checkout/quote", api.CheckoutQuote)
		authR.Post("/api/orders", api.CreateOrder)
		authR.Get("/api/orders/{id}", api.GetMyOrder)
		authR.Post("/api/orders/{id}/cancel", api.CancelMyOrder)
		authR.Get("/api/products/{id}/review-eligibility", api.GetProductReviewEligibility)
		authR.Post("/api/products/{id}/reviews", api.UpsertProductReview)
		authR.Route("/api/admin", func(adm chi.Router) {
			adm.Use(middleware.RequireAdmin)
			adm.Get("/dashboard", api.AdminDashboard)
			adm.Post("/products", api.AdminCreateProduct)
			adm.Put("/orders/{id}/status", api.AdminUpdateOrderStatus)
		})
	})
	return r
}

func validOrderPayload(pid uuid.UUID) map[string]any {
	return map[string]any{
		"items":          []map[string]any{{"product_id": pid.String(), "quantity": 2}},
		"recipient_name": "Budi Santoso",
		"phone":          "081234567890",
		"province":       "DI Yogyakarta",
		"regency":        "Sleman",
		"district":       "Depok",
		"village":        "Condongcatur",
		"street_address": "Jl. Ringroad Utara No. 12",
		"landmark":       "Sebelah apotek hijau",
		"latitude":       -7.758,
		"longitude":      110.402,
		"cod_confirmed":  true,
	}
}

func TestMarketplaceSecurityAndBusinessRules(t *testing.T) {
	store := newMockStore()
	var prodID uuid.UUID
	for id := range store.products {
		prodID = id
	}

	buyerAID := uuid.New()
	buyerAToken := makeJWT(buyerAID, "pembeli.a@gmail.com")
	buyerBID := uuid.New()
	buyerBToken := makeJWT(buyerBID, "pembeli.b@gmail.com")
	adminID := uuid.New()
	adminToken := makeJWT(adminID, "admin@pasarlokal.id")

	router := setupTestRouter(store, &fakeRouteProvider{configured: true, distanceKm: 3.2})

	t.Run("1. Pengunjung dapat melihat katalog", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/products", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
	})

	t.Run("2. Pengguna tanpa login tidak dapat membuat pesanan", func(t *testing.T) {
		body, _ := json.Marshal(validOrderPayload(prodID))
		req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", rec.Code)
		}
	})

	t.Run("3. Pembeli tidak bisa mengakses endpoint admin & 4. tidak bisa mengangkat diri jadi admin", func(t *testing.T) {
		// Meski token punya klaim lain, hanya ADMIN_EMAIL yang bisa akses admin
		req := httptest.NewRequest(http.MethodPost, "/api/admin/products", bytes.NewReader([]byte(`{"name":"X","price_idr":1000,"stock":1}`)))
		req.Header.Set("Authorization", "Bearer "+buyerAToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for buyer accessing admin, got %d", rec.Code)
		}

		meReq := httptest.NewRequest(http.MethodGet, "/api/me", nil)
		meReq.Header.Set("Authorization", "Bearer "+buyerAToken)
		meRec := httptest.NewRecorder()
		router.ServeHTTP(meRec, meReq)
		var me models.Profile
		_ = json.Unmarshal(meRec.Body.Bytes(), &me)
		if me.Role != "buyer" {
			t.Fatalf("expected role buyer, got %s", me.Role)
		}
	})

	t.Run("5. Harga & ongkir dihitung ulang di backend + 6. Pembeli A tidak bisa baca pesanan/alamat Pembeli B", func(t *testing.T) {
		body, _ := json.Marshal(validOrderPayload(prodID))
		req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+buyerAToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
		}
		var created models.Order
		_ = json.Unmarshal(rec.Body.Bytes(), &created)
		// 2 * 72000 = 144000; 3.2 km dibulatkan ke atas = 4 km -> 5000 + 4*2000 = 13000; total = 157000
		if created.SubtotalIDR != 144000 || created.ShippingFeeIDR != 13000 || created.TotalCODIDR != 157000 {
			t.Fatalf("unexpected totals: subtotal=%d ship=%d total=%d", created.SubtotalIDR, created.ShippingFeeIDR, created.TotalCODIDR)
		}

		// Pembeli B mencoba membaca pesanan Pembeli A
		readReq := httptest.NewRequest(http.MethodGet, "/api/orders/"+created.ID.String(), nil)
		readReq.Header.Set("Authorization", "Bearer "+buyerBToken)
		readRec := httptest.NewRecorder()
		router.ServeHTTP(readRec, readReq)
		if readRec.Code != http.StatusNotFound {
			t.Fatalf("expected 404 when buyer B reads buyer A order, got %d", readRec.Code)
		}
	})

	t.Run("7. Stok tidak bisa menjadi negatif", func(t *testing.T) {
		// Sisa stok sekarang 3 (awal 5 - 2). Mencoba beli 4 harus gagal 409.
		p := validOrderPayload(prodID)
		p["items"] = []map[string]any{{"product_id": prodID.String(), "quantity": 4}}
		body, _ := json.Marshal(p)
		req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+buyerBToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusConflict {
			t.Fatalf("expected 409 for insufficient stock, got %d", rec.Code)
		}
	})

	t.Run("8. Layanan peta belum dikonfigurasi gagal dengan aman (pending_confirmation)", func(t *testing.T) {
		unconfRouter := setupTestRouter(store, &fakeRouteProvider{configured: false})
		qBody, _ := json.Marshal(map[string]any{
			"items":     []map[string]any{{"product_id": prodID.String(), "quantity": 1}},
			"latitude":  -7.75,
			"longitude": 110.40,
		})
		req := httptest.NewRequest(http.MethodPost, "/api/checkout/quote", bytes.NewReader(qBody))
		req.Header.Set("Authorization", "Bearer "+buyerAToken)
		rec := httptest.NewRecorder()
		unconfRouter.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		var q models.CheckoutQuoteResponse
		_ = json.Unmarshal(rec.Body.Bytes(), &q)
		if q.ShippingStatus != models.ShippingStatusPendingConfirmation || q.RouteDistanceKm != nil {
			t.Fatalf("expected pending_confirmation without fake distance, got %+v", q)
		}
	})

	t.Run("9. Pesanan di luar radius ditolak", func(t *testing.T) {
		farRouter := setupTestRouter(store, &fakeRouteProvider{configured: true, distanceKm: 28.5})
		body, _ := json.Marshal(validOrderPayload(prodID))
		req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+buyerAToken)
		rec := httptest.NewRecorder()
		farRouter.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 out of radius, got %d", rec.Code)
		}
	})

	t.Run("10. Pembatalan hanya diizinkan sebelum disiapkan & 11. Perubahan status hanya oleh admin", func(t *testing.T) {
		var orderID uuid.UUID
		for id := range store.orders {
			orderID = id
			break
		}
		// Pembeli mencoba ubah status via admin endpoint -> 403
		stBody, _ := json.Marshal(map[string]string{"status": "disiapkan"})
		badStReq := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+orderID.String()+"/status", bytes.NewReader(stBody))
		badStReq.Header.Set("Authorization", "Bearer "+buyerAToken)
		badStRec := httptest.NewRecorder()
		router.ServeHTTP(badStRec, badStReq)
		if badStRec.Code != http.StatusForbidden {
			t.Fatalf("expected 403, got %d", badStRec.Code)
		}

		// Admin mengubah status menjadi 'disiapkan'
		admReq := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+orderID.String()+"/status", bytes.NewReader(stBody))
		admReq.Header.Set("Authorization", "Bearer "+adminToken)
		admRec := httptest.NewRecorder()
		router.ServeHTTP(admRec, admReq)
		if admRec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", admRec.Code)
		}

		// Pembeli mencoba membatalkan pesanan yang sudah disiapkan -> 409 Conflict
		cancelReq := httptest.NewRequest(http.MethodPost, "/api/orders/"+orderID.String()+"/cancel", bytes.NewReader([]byte(`{"reason":"Ingin batal"}`)))
		cancelReq.Header.Set("Authorization", "Bearer "+buyerAToken)
		cancelRec := httptest.NewRecorder()
		router.ServeHTTP(cancelRec, cancelReq)
		if cancelRec.Code != http.StatusConflict {
			t.Fatalf("expected 409 when cancelling prepared order, got %d", cancelRec.Code)
		}
	})

	t.Run("12. Validasi alamat dan koordinat", func(t *testing.T) {
		badPayload := validOrderPayload(prodID)
		badPayload["latitude"] = 123.45 // invalid earth latitude
		body, _ := json.Marshal(badPayload)
		req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+buyerAToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for invalid coordinate, got %d", rec.Code)
		}
	})

	t.Run("13. Error database tidak membocorkan kredensial atau query internal", func(t *testing.T) {
		store.failDB = true
		defer func() { store.failDB = false }()
		req := httptest.NewRequest(http.MethodGet, "/api/products", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("expected 500, got %d", rec.Code)
		}
		bodyStr := rec.Body.String()
		if bytes.Contains([]byte(bodyStr), []byte("SELECT")) || bytes.Contains([]byte(bodyStr), []byte("secret")) {
			t.Fatalf("database internal details leaked in response: %s", bodyStr)
		}
	})

	t.Run("14. Pembeli A tidak bisa membaca, mengubah, atau menghapus alamat Pembeli B", func(t *testing.T) {
		addrBody, _ := json.Marshal(map[string]any{
			"label":          "Rumah A",
			"recipient_name": "Pembeli A",
			"phone":          "081234567890",
			"province":       "DI Yogyakarta",
			"regency":        "Sleman",
			"district":       "Depok",
			"village":        "Condongcatur",
			"street_address": "Jl. Anggajaya No. 1",
			"landmark":       "Dekat balai desa",
			"latitude":       -7.755,
			"longitude":      110.399,
			"is_primary":     true,
		})
		createReq := httptest.NewRequest(http.MethodPost, "/api/addresses", bytes.NewReader(addrBody))
		createReq.Header.Set("Authorization", "Bearer "+buyerAToken)
		createRec := httptest.NewRecorder()
		router.ServeHTTP(createRec, createReq)
		if createRec.Code != http.StatusCreated {
			t.Fatalf("expected 201 creating address, got %d", createRec.Code)
		}
		var createdAddr models.Address
		_ = json.Unmarshal(createRec.Body.Bytes(), &createdAddr)

		// Pembeli B daftar alamatnya sendiri -> tidak boleh berisi alamat A
		listBReq := httptest.NewRequest(http.MethodGet, "/api/addresses", nil)
		listBReq.Header.Set("Authorization", "Bearer "+buyerBToken)
		listBRec := httptest.NewRecorder()
		router.ServeHTTP(listBRec, listBReq)
		if bytes.Contains(listBRec.Body.Bytes(), []byte(createdAddr.ID.String())) {
			t.Fatalf("buyer B could read buyer A address")
		}

		// Pembeli B mencoba hapus alamat A -> 404
		delBReq := httptest.NewRequest(http.MethodDelete, "/api/addresses/"+createdAddr.ID.String(), nil)
		delBReq.Header.Set("Authorization", "Bearer "+buyerBToken)
		delBRec := httptest.NewRecorder()
		router.ServeHTTP(delBRec, delBReq)
		if delBRec.Code != http.StatusNotFound {
			t.Fatalf("expected 404 when buyer B deletes buyer A address, got %d", delBRec.Code)
		}
	})

	t.Run("15. Dua checkout bersamaan pada stok terakhir tetap aman dan stok tidak negatif", func(t *testing.T) {
		// Sisa stok prodID sekarang 3. Buat 2 goroutine masing-masing pesan 2 unit bersamaan.
		var successCount int32
		var conflictCount int32
		var wg sync.WaitGroup
		for i := 0; i < 2; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				body, _ := json.Marshal(validOrderPayload(prodID))
				req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
				req.Header.Set("Authorization", "Bearer "+buyerAToken)
				rec := httptest.NewRecorder()
				router.ServeHTTP(rec, req)
				if rec.Code == http.StatusCreated {
					atomic.AddInt32(&successCount, 1)
				} else if rec.Code == http.StatusConflict {
					atomic.AddInt32(&conflictCount, 1)
				}
			}()
		}
		wg.Wait()
		if successCount != 1 || conflictCount != 1 {
			t.Fatalf("expected exactly 1 success and 1 conflict, got success=%d conflict=%d", successCount, conflictCount)
		}
		if store.products[prodID].Stock < 0 {
			t.Fatalf("stock went negative: %d", store.products[prodID].Stock)
		}
	})

	t.Run("16. Rating bintang & ulasan hanya diizinkan setelah pesanan berstatus selesai", func(t *testing.T) {
		reviewURL := "/api/products/" + prodID.String() + "/reviews"

		// Pembeli B belum pernah menyelesaikan pesanan prodID -> 403 REVIEW_NOT_ELIGIBLE
		badBody, _ := json.Marshal(map[string]any{"rating": 5, "comment": "Berasnya pulen banget!"})
		reqB := httptest.NewRequest(http.MethodPost, reviewURL, bytes.NewReader(badBody))
		reqB.Header.Set("Authorization", "Bearer "+buyerBToken)
		recB := httptest.NewRecorder()
		router.ServeHTTP(recB, reqB)
		if recB.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for buyer without completed order, got %d (%s)", recB.Code, recB.Body.String())
		}

		// Pastikan Pembeli A punya 1 pesanan berstatus selesai untuk prodID
		completedOrder := models.Order{
			ID:     uuid.New(),
			UserID: buyerAID,
			Status: models.OrderStatusSelesai,
			Items:  []models.OrderItem{{ProductID: prodID, Quantity: 1}},
		}
		store.mu.Lock()
		store.orders[completedOrder.ID] = completedOrder
		store.mu.Unlock()

		// Validasi rating di luar 1..5 -> 400
		invalidBody, _ := json.Marshal(map[string]any{"rating": 6, "comment": "Rating tidak valid"})
		reqInv := httptest.NewRequest(http.MethodPost, reviewURL, bytes.NewReader(invalidBody))
		reqInv.Header.Set("Authorization", "Bearer "+buyerAToken)
		recInv := httptest.NewRecorder()
		router.ServeHTTP(recInv, reqInv)
		if recInv.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for out-of-range rating, got %d", recInv.Code)
		}

		// Pembeli A mengirim ulasan valid setelah barang diterima -> 201
		okBody, _ := json.Marshal(map[string]any{"rating": 5, "comment": "Beras wangi, pengantaran COD tepat waktu."})
		reqOK := httptest.NewRequest(http.MethodPost, reviewURL, bytes.NewReader(okBody))
		reqOK.Header.Set("Authorization", "Bearer "+buyerAToken)
		recOK := httptest.NewRecorder()
		router.ServeHTTP(recOK, reqOK)
		if recOK.Code != http.StatusCreated {
			t.Fatalf("expected 201 creating review, got %d (%s)", recOK.Code, recOK.Body.String())
		}

		// Endpoint publik daftar ulasan mengembalikan rata-rata & item
		listReq := httptest.NewRequest(http.MethodGet, reviewURL, nil)
		listRec := httptest.NewRecorder()
		router.ServeHTTP(listRec, listReq)
		if listRec.Code != http.StatusOK {
			t.Fatalf("expected 200 listing reviews, got %d", listRec.Code)
		}
		var listRes models.ProductReviewListResponse
		_ = json.Unmarshal(listRec.Body.Bytes(), &listRes)
		if listRes.Summary.TotalReviews != 1 || listRes.Summary.AverageRating != 5 {
			t.Fatalf("unexpected review summary: %+v", listRes.Summary)
		}

		// Cek daftar produk publik memuat avg_rating, review_count, dan sold_count dari pesanan selesai
		prodListReq := httptest.NewRequest(http.MethodGet, "/api/products", nil)
		prodListRec := httptest.NewRecorder()
		router.ServeHTTP(prodListRec, prodListReq)
		if prodListRec.Code != http.StatusOK {
			t.Fatalf("expected 200 listing products, got %d", prodListRec.Code)
		}
		var prodListRes struct {
			Items []models.Product `json:"items"`
		}
		_ = json.Unmarshal(prodListRec.Body.Bytes(), &prodListRes)
		if len(prodListRes.Items) == 0 || prodListRes.Items[0].SoldCount < 1 || prodListRes.Items[0].ReviewCount != 1 {
			t.Fatalf("expected sold_count >= 1 and review_count == 1, got %+v", prodListRes.Items)
		}
	})

	t.Run("17. Varian produk (harga, stok varian, dan kalkulasi profit)", func(t *testing.T) {
		varProdID := uuid.New()
		activeTrue := true
		store.mu.Lock()
		store.products[varProdID] = models.Product{
			ID:           varProdID,
			Name:         "Minyak Goreng Kemasan",
			Slug:         "minyak-goreng-kemasan",
			VenueSlug:    "minimarket",
			PriceIDR:     18000,
			CostPriceIDR: 15000,
			Stock:        6,
			Unit:         "pcs",
			IsActive:     true,
			Variants: []models.ProductVariant{
				{ID: "var-1l", Name: "1 Liter", PriceIDR: 18000, CostPriceIDR: 15000, Stock: 4, IsActive: &activeTrue},
				{ID: "var-2l", Name: "2 Liter", PriceIDR: 35000, CostPriceIDR: 29000, Stock: 2, IsActive: &activeTrue},
			},
		}
		store.mu.Unlock()

		orderPayload := validOrderPayload(varProdID)
		orderPayload["items"] = []map[string]any{{"product_id": varProdID.String(), "variant_id": "var-2l", "quantity": 2}}
		body, _ := json.Marshal(orderPayload)
		req := httptest.NewRequest(http.MethodPost, "/api/orders", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+buyerAToken)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201 for variant order, got %d (%s)", rec.Code, rec.Body.String())
		}
		var created models.Order
		_ = json.Unmarshal(rec.Body.Bytes(), &created)
		// 2 * 35000 = 70000; 3.2 km -> 13000 ongkir
		if created.SubtotalIDR != 70000 || len(created.Items) != 1 || created.Items[0].VariantNameSnapshot != "2 Liter" {
			t.Fatalf("unexpected variant order subtotal or snapshot: %+v", created)
		}

		// Admin selesaikan pesanan varian -> profit = (35000 - 29000) * 2 = 12000
		doneBody, _ := json.Marshal(map[string]string{"status": models.OrderStatusSelesai})
		doneReq := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+created.ID.String()+"/status", bytes.NewReader(doneBody))
		doneReq.Header.Set("Authorization", "Bearer "+adminToken)
		doneRec := httptest.NewRecorder()
		router.ServeHTTP(doneRec, doneReq)
		if doneRec.Code != http.StatusOK {
			t.Fatalf("expected 200 completing variant order, got %d", doneRec.Code)
		}

		dashReq := httptest.NewRequest(http.MethodGet, "/api/admin/dashboard", nil)
		dashReq.Header.Set("Authorization", "Bearer "+adminToken)
		dashRec := httptest.NewRecorder()
		router.ServeHTTP(dashRec, dashReq)
		if dashRec.Code != http.StatusOK {
			t.Fatalf("expected 200 admin dashboard, got %d", dashRec.Code)
		}
		var summary models.AdminDashboardSummary
		_ = json.Unmarshal(dashRec.Body.Bytes(), &summary)
		if summary.CompletedProfitIDR < 12000 {
			t.Fatalf("expected completed_profit_idr >= 12000, got %d", summary.CompletedProfitIDR)
		}
	})

	t.Run("18. Lampiran foto ulasan divalidasi dengan benar", func(t *testing.T) {
		reviewURL := "/api/products/" + prodID.String() + "/reviews"
		// Lebih dari 3 foto harus ditolak 400
		tooManyPhotosBody, _ := json.Marshal(map[string]any{
			"rating":  5,
			"comment": "Foto kebanyakan untuk test validasi",
			"photos":  []string{"https://img.example/1.jpg", "https://img.example/2.jpg", "https://img.example/3.jpg", "https://img.example/4.jpg"},
		})
		reqBad := httptest.NewRequest(http.MethodPost, reviewURL, bytes.NewReader(tooManyPhotosBody))
		reqBad.Header.Set("Authorization", "Bearer "+buyerAToken)
		recBad := httptest.NewRecorder()
		router.ServeHTTP(recBad, reqBad)
		if recBad.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 when attaching >3 review photos, got %d", recBad.Code)
		}

		// Maksimal 3 foto valid diperbolehkan
		validPhotosBody, _ := json.Marshal(map[string]any{
			"rating":  5,
			"comment": "Barang diterima lengkap dengan foto bukti.",
			"photos":  []string{"https://img.example/1.jpg", "https://img.example/2.jpg"},
		})
		reqOK := httptest.NewRequest(http.MethodPost, reviewURL, bytes.NewReader(validPhotosBody))
		reqOK.Header.Set("Authorization", "Bearer "+buyerAToken)
		recOK := httptest.NewRecorder()
		router.ServeHTTP(recOK, reqOK)
		if recOK.Code != http.StatusOK && recOK.Code != http.StatusCreated {
			t.Fatalf("expected 200 or 201 for valid review photos, got %d (%s)", recOK.Code, recOK.Body.String())
		}
	})
}
