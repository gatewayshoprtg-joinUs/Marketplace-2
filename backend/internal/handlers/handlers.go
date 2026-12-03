package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"pasarlokal-api/internal/middleware"
	"pasarlokal-api/internal/models"
	"pasarlokal-api/internal/repository"
	"pasarlokal-api/internal/routing"
)

const publicConfigCacheTTL = 15 * time.Second

type API struct {
	store         repository.Store
	routeProvider routing.RouteDistanceProvider
	logger        *slog.Logger

	cacheMu            sync.RWMutex
	cachedSettings     *models.StoreSettings
	settingsCachedAt   time.Time
	cachedCategories   []models.Category
	categoriesCachedAt time.Time
}

func NewAPI(store repository.Store, routeProvider routing.RouteDistanceProvider, logger *slog.Logger) *API {
	return &API{
		store:         store,
		routeProvider: routeProvider,
		logger:        logger,
	}
}

func (a *API) getStoreSettingsCached(ctx context.Context) (models.StoreSettings, error) {
	now := time.Now()
	a.cacheMu.RLock()
	if a.cachedSettings != nil && now.Sub(a.settingsCachedAt) < publicConfigCacheTTL {
		st := *a.cachedSettings
		a.cacheMu.RUnlock()
		return st, nil
	}
	a.cacheMu.RUnlock()

	st, err := a.store.GetStoreSettings(ctx)
	if err != nil {
		return models.StoreSettings{}, err
	}
	a.cacheMu.Lock()
	copySt := st
	a.cachedSettings = &copySt
	a.settingsCachedAt = time.Now()
	a.cacheMu.Unlock()
	return st, nil
}

func (a *API) invalidateStoreSettingsCache() {
	a.cacheMu.Lock()
	a.cachedSettings = nil
	a.settingsCachedAt = time.Time{}
	a.cacheMu.Unlock()
}

func (a *API) listPublicCategoriesCached(ctx context.Context) ([]models.Category, error) {
	now := time.Now()
	a.cacheMu.RLock()
	if a.cachedCategories != nil && now.Sub(a.categoriesCachedAt) < publicConfigCacheTTL {
		out := make([]models.Category, len(a.cachedCategories))
		copy(out, a.cachedCategories)
		a.cacheMu.RUnlock()
		return out, nil
	}
	a.cacheMu.RUnlock()

	cats, err := a.store.ListCategories(ctx, false)
	if err != nil {
		return nil, err
	}
	if cats == nil {
		cats = []models.Category{}
	}
	a.cacheMu.Lock()
	copyCats := make([]models.Category, len(cats))
	copy(copyCats, cats)
	a.cachedCategories = copyCats
	a.categoriesCachedAt = time.Now()
	a.cacheMu.Unlock()
	return cats, nil
}

func (a *API) invalidateCategoriesCache() {
	a.cacheMu.Lock()
	a.cachedCategories = nil
	a.categoriesCachedAt = time.Time{}
	a.cacheMu.Unlock()
}

func parsePagination(r *http.Request) (int, int) {
	limit := 0
	offset := 0
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil && v > 0 {
			if v > 200 {
				v = 200
			}
			limit = v
		}
	}
	if raw := strings.TrimSpace(r.URL.Query().Get("offset")); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil && v >= 0 {
			offset = v
		}
	}
	return limit, offset
}

func (a *API) Health(w http.ResponseWriter, r *http.Request) {
	if err := a.store.Ping(r.Context()); err != nil {
		a.logger.Error("health_check_db_failed", "err_type", "db_unavailable")
		writeError(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Layanan basis data sedang tidak tersedia.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status": "ok",
	})
}

func (a *API) GetPublicStoreConfig(w http.ResponseWriter, r *http.Request) {
	st, err := a.getStoreSettingsCached(r.Context())
	if err != nil {
		a.handleInternalErr(w, "get_store_config", err)
		return
	}
	coordsSet := st.Latitude != nil && st.Longitude != nil
	writeJSON(w, http.StatusOK, models.PublicStoreConfig{
		StoreName:              st.StoreName,
		LogoText:               st.LogoText,
		LogoURL:                st.LogoURL,
		PrimaryColor:           st.PrimaryColor,
		WhatsAppNumber:         st.WhatsAppNumber,
		StoreAddress:           st.StoreAddress,
		RegencyName:            st.RegencyName,
		StoreCoordinatesSet:    coordsSet,
		Latitude:               st.Latitude,
		Longitude:              st.Longitude,
		ServiceRadiusKm:        st.ServiceRadiusKm,
		BaseShippingFeeIDR:     st.BaseShippingFeeIDR,
		PerKmFeeIDR:            st.PerKmFeeIDR,
		RoundUpKm:              st.RoundUpKm,
		ProvisionalShippingIDR: st.ProvisionalShippingIDR,
		RoutingConfigured:      a.routeProvider.IsConfigured(),
		OperatingDays:             st.OperatingDays,
		OperatingOpenTime:         st.OperatingOpenTime,
		OperatingCloseTime:        st.OperatingCloseTime,
		ProductGridColumnsMobile:  st.ProductGridColumnsMobile,
		ProductGridColumnsDesktop: st.ProductGridColumnsDesktop,
	})
}

func (a *API) ListCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := a.listPublicCategoriesCached(r.Context())
	if err != nil {
		a.handleInternalErr(w, "list_categories", err)
		return
	}
	if cats == nil {
		cats = []models.Category{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": cats})
}

func (a *API) ListProducts(w http.ResponseWriter, r *http.Request) {
	cat := strings.TrimSpace(r.URL.Query().Get("category"))
	venue := strings.TrimSpace(r.URL.Query().Get("venue"))
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	limit, offset := parsePagination(r)
	items, err := a.store.ListProducts(r.Context(), cat, venue, q, false, limit, offset)
	if err != nil {
		a.handleInternalErr(w, "list_products", err)
		return
	}
	if items == nil {
		items = []models.Product{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (a *API) GetProduct(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID produk tidak valid.")
		return
	}
	p, err := a.store.GetProductByID(r.Context(), id, false)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Produk tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "get_product", err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (a *API) ListProductReviews(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID produk tidak valid.")
		return
	}
	res, err := a.store.ListProductReviews(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Produk tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "list_product_reviews", err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (a *API) GetProductReviewEligibility(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID produk tidak valid.")
		return
	}
	res, err := a.store.GetProductReviewEligibility(r.Context(), id, user.ID)
	if err != nil {
		a.handleInternalErr(w, "review_eligibility", err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (a *API) UpsertProductReview(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID produk tidak valid.")
		return
	}
	var req models.CreateProductReviewRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if err := models.ValidateReviewInput(req.Rating, req.Comment); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	if err := models.ValidateReviewPhotos(req.Photos); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	if _, err := a.store.UpsertProfile(r.Context(), user.ID, user.Email, user.FullName, user.IsAdmin); err != nil {
		a.handleInternalErr(w, "ensure_profile_for_review", err)
		return
	}
	rev, created, err := a.store.UpsertProductReview(r.Context(), id, user.ID, req.Rating, req.Comment, req.Photos, req.OrderID)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Produk tidak ditemukan.")
		return
	}
	if errors.Is(err, repository.ErrReviewNotEligible) {
		writeError(w, http.StatusForbidden, "REVIEW_NOT_ELIGIBLE", err.Error())
		return
	}
	if errors.Is(err, repository.ErrReviewAlreadySubmitted) {
		writeError(w, http.StatusConflict, "REVIEW_ALREADY_SUBMITTED", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "upsert_product_review", err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	writeJSON(w, status, rev)
}

func (a *API) GetMe(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	profile, err := a.store.UpsertProfile(r.Context(), user.ID, user.Email, user.FullName, user.IsAdmin)
	if err != nil {
		a.handleInternalErr(w, "get_me", err)
		return
	}
	writeJSON(w, http.StatusOK, profile)
}

func (a *API) UpdateMe(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	var body struct {
		FullName string `json:"full_name"`
		Phone    string `json:"phone"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if len(strings.TrimSpace(body.FullName)) < 2 || len(body.FullName) > 100 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Nama lengkap minimal 2 dan maksimal 100 karakter.")
		return
	}
	if _, err := a.store.UpsertProfile(r.Context(), user.ID, user.Email, body.FullName, user.IsAdmin); err != nil {
		a.handleInternalErr(w, "upsert_profile", err)
		return
	}
	profile, err := a.store.UpdateProfileInfo(r.Context(), user.ID, strings.TrimSpace(body.FullName), strings.TrimSpace(body.Phone))
	if err != nil {
		a.handleInternalErr(w, "update_me", err)
		return
	}
	writeJSON(w, http.StatusOK, profile)
}

func (a *API) DeleteMe(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	if err := a.store.DeleteAccountData(r.Context(), user.ID); err != nil {
		a.handleInternalErr(w, "delete_me", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Profil dan seluruh alamat tersimpan Anda telah dihapus/dianonimkan.",
	})
}

func (a *API) ListAddresses(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	list, err := a.store.ListAddresses(r.Context(), user.ID)
	if err != nil {
		a.handleInternalErr(w, "list_addresses", err)
		return
	}
	if list == nil {
		list = []models.Address{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list})
}

func (a *API) CreateAddress(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	var req models.Address
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if err := models.ValidateAddressFields(req.RecipientName, req.Phone, req.Province, req.Regency, req.District, req.Village, req.StreetAddress, req.Landmark); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	if err := models.ValidateCoordinates(req.Latitude, req.Longitude); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_COORDINATES", err.Error())
		return
	}
	if _, err := a.store.UpsertProfile(r.Context(), user.ID, user.Email, user.FullName, user.IsAdmin); err != nil {
		a.handleInternalErr(w, "ensure_profile", err)
		return
	}
	req.UserID = user.ID
	if strings.TrimSpace(req.Label) == "" {
		req.Label = "Rumah"
	}
	created, err := a.store.CreateAddress(r.Context(), req)
	if err != nil {
		a.handleInternalErr(w, "create_address", err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (a *API) UpdateAddress(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	addrID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID alamat tidak valid.")
		return
	}
	var req models.Address
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if err := models.ValidateAddressFields(req.RecipientName, req.Phone, req.Province, req.Regency, req.District, req.Village, req.StreetAddress, req.Landmark); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	if err := models.ValidateCoordinates(req.Latitude, req.Longitude); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_COORDINATES", err.Error())
		return
	}
	req.ID = addrID
	req.UserID = user.ID
	updated, err := a.store.UpdateAddress(r.Context(), req)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Alamat tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "update_address", err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *API) DeleteAddress(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	addrID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID alamat tidak valid.")
		return
	}
	err = a.store.DeleteAddress(r.Context(), user.ID, addrID)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Alamat tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "delete_address", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "Alamat berhasil dihapus."})
}

func (a *API) CheckoutQuote(w http.ResponseWriter, r *http.Request) {
	var req models.CheckoutQuoteRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if len(req.Items) == 0 {
		writeError(w, http.StatusBadRequest, "EMPTY_ITEMS", "Keranjang belanja tidak boleh kosong.")
		return
	}
	if err := models.ValidateCoordinates(req.Latitude, req.Longitude); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_COORDINATES", err.Error())
		return
	}

	subtotal, err := a.store.GetProductsForQuote(r.Context(), req.Items)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "PRODUCT_NOT_FOUND", "Salah satu produk tidak ditemukan.")
		return
	}
	if errors.Is(err, repository.ErrInsufficientStock) {
		writeError(w, http.StatusConflict, "INSUFFICIENT_STOCK", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "checkout_quote_products", err)
		return
	}

	settings, err := a.getStoreSettingsCached(r.Context())
	if err != nil {
		a.handleInternalErr(w, "checkout_quote_settings", err)
		return
	}

	quote := routing.CalculateShippingQuote(r.Context(), a.routeProvider, settings, subtotal, req.Latitude, req.Longitude)
	if quote.OutOfRadius {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{
			"error": map[string]string{
				"code":    "OUT_OF_SERVICE_RADIUS",
				"message": quote.Message,
			},
			"quote": quote,
		})
		return
	}
	writeJSON(w, http.StatusOK, quote)
}

func (a *API) CreateOrder(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	var req models.CreateOrderRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if len(req.Items) == 0 {
		writeError(w, http.StatusBadRequest, "EMPTY_ITEMS", "Keranjang belanja tidak boleh kosong.")
		return
	}
	if !req.CODConfirmed {
		writeError(w, http.StatusBadRequest, "COD_CONFIRMATION_REQUIRED", "Anda harus menyetujui pembayaran tunai di tempat (COD) saat barang diterima.")
		return
	}
	if err := models.ValidateAddressFields(req.RecipientName, req.Phone, req.Province, req.Regency, req.District, req.Village, req.StreetAddress, req.Landmark); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	if err := models.ValidateCoordinates(req.Latitude, req.Longitude); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_COORDINATES", err.Error())
		return
	}
	if len(req.CourierNote) > 300 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Catatan untuk kurir maksimal 300 karakter.")
		return
	}

	// Pastikan profil tercatat di DB
	if _, err := a.store.UpsertProfile(r.Context(), user.ID, user.Email, user.FullName, user.IsAdmin); err != nil {
		a.handleInternalErr(w, "ensure_profile_order", err)
		return
	}

	// Hitung ulang subtotal dan ongkir dari server — jangan pernah percaya angka dari frontend.
	subtotal, err := a.store.GetProductsForQuote(r.Context(), req.Items)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "PRODUCT_NOT_FOUND", "Salah satu produk tidak ditemukan.")
		return
	}
	if errors.Is(err, repository.ErrInsufficientStock) {
		writeError(w, http.StatusConflict, "INSUFFICIENT_STOCK", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "create_order_quote", err)
		return
	}

	settings, err := a.getStoreSettingsCached(r.Context())
	if err != nil {
		a.handleInternalErr(w, "create_order_settings", err)
		return
	}

	quote := routing.CalculateShippingQuote(r.Context(), a.routeProvider, settings, subtotal, req.Latitude, req.Longitude)
	if quote.OutOfRadius {
		writeError(w, http.StatusUnprocessableEntity, "OUT_OF_SERVICE_RADIUS", quote.Message)
		return
	}

	order, err := a.store.CreateOrderTx(
		r.Context(),
		req,
		user.ID,
		user.Email,
		quote.RouteDistanceKm,
		quote.ShippingStatus,
		quote.FormulaExplanation,
		quote.ShippingFeeIDR,
	)
	if errors.Is(err, repository.ErrInsufficientStock) {
		writeError(w, http.StatusConflict, "INSUFFICIENT_STOCK", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "create_order_tx", err)
		return
	}

	writeJSON(w, http.StatusCreated, order)
}

func (a *API) ListMyOrders(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	orders, err := a.store.ListBuyerOrders(r.Context(), user.ID)
	if err != nil {
		a.handleInternalErr(w, "list_buyer_orders", err)
		return
	}
	if orders == nil {
		orders = []models.Order{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": orders})
}

func (a *API) GetMyOrder(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID pesanan tidak valid.")
		return
	}
	order, err := a.store.GetBuyerOrder(r.Context(), user.ID, orderID)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Pesanan tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "get_buyer_order", err)
		return
	}
	writeJSON(w, http.StatusOK, order)
}

func (a *API) CancelMyOrder(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID pesanan tidak valid.")
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = decodeJSON(r, &body)
	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "Dibatalkan oleh pembeli"
	}
	order, err := a.store.CancelBuyerOrder(r.Context(), user.ID, user.Email, orderID, reason)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Pesanan tidak ditemukan.")
		return
	}
	if errors.Is(err, repository.ErrInvalidTransition) {
		writeError(w, http.StatusConflict, "CANCEL_NOT_ALLOWED", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "cancel_buyer_order", err)
		return
	}
	writeJSON(w, http.StatusOK, order)
}

// --- ADMIN HANDLERS ---

func (a *API) AdminDashboard(w http.ResponseWriter, r *http.Request) {
	sum, err := a.store.GetAdminDashboardSummary(r.Context())
	if err != nil {
		a.handleInternalErr(w, "admin_dashboard", err)
		return
	}
	writeJSON(w, http.StatusOK, sum)
}

func (a *API) AdminListProducts(w http.ResponseWriter, r *http.Request) {
	cat := strings.TrimSpace(r.URL.Query().Get("category"))
	venue := strings.TrimSpace(r.URL.Query().Get("venue"))
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	limit, offset := parsePagination(r)
	items, err := a.store.ListProducts(r.Context(), cat, venue, q, true, limit, offset)
	if err != nil {
		a.handleInternalErr(w, "admin_list_products", err)
		return
	}
	if items == nil {
		items = []models.Product{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (a *API) AdminCreateProduct(w http.ResponseWriter, r *http.Request) {
	var p models.Product
	if err := decodeJSON(r, &p); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if err := validateProductInput(&p); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	created, err := a.store.CreateProduct(r.Context(), p)
	if err != nil {
		a.handleInternalErr(w, "admin_create_product", err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (a *API) AdminUpdateProduct(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID produk tidak valid.")
		return
	}
	var p models.Product
	if err := decodeJSON(r, &p); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if err := validateProductInput(&p); err != nil {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}
	p.ID = id
	updated, err := a.store.UpdateProduct(r.Context(), p)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Produk tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_update_product", err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *API) AdminDeleteProduct(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID produk tidak valid.")
		return
	}
	err = a.store.DeleteProduct(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Produk tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_delete_product", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "Produk berhasil dihapus atau dinonaktifkan."})
}

func (a *API) AdminListCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := a.store.ListCategories(r.Context(), true)
	if err != nil {
		a.handleInternalErr(w, "admin_list_categories", err)
		return
	}
	if cats == nil {
		cats = []models.Category{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": cats})
}

func (a *API) AdminCreateCategory(w http.ResponseWriter, r *http.Request) {
	var c models.Category
	if err := decodeJSON(r, &c); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if len(strings.TrimSpace(c.Name)) < 2 || len(c.Name) > 60 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Nama kategori 2–60 karakter.")
		return
	}
	if strings.TrimSpace(c.Slug) == "" {
		c.Slug = slugify(c.Name)
	}
	if c.IconName == "" {
		c.IconName = "package"
	}
	created, err := a.store.CreateCategory(r.Context(), c)
	if err != nil {
		a.handleInternalErr(w, "admin_create_category", err)
		return
	}
	a.invalidateCategoriesCache()
	writeJSON(w, http.StatusCreated, created)
}

func (a *API) AdminUpdateCategory(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID kategori tidak valid.")
		return
	}
	var c models.Category
	if err := decodeJSON(r, &c); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if len(strings.TrimSpace(c.Name)) < 2 || len(c.Name) > 60 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Nama kategori 2–60 karakter.")
		return
	}
	if strings.TrimSpace(c.Slug) == "" {
		c.Slug = slugify(c.Name)
	}
	c.ID = id
	updated, err := a.store.UpdateCategory(r.Context(), c)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Kategori tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_update_category", err)
		return
	}
	a.invalidateCategoriesCache()
	writeJSON(w, http.StatusOK, updated)
}

func (a *API) AdminDeleteCategory(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID kategori tidak valid.")
		return
	}
	err = a.store.DeleteCategory(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Kategori tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_delete_category", err)
		return
	}
	a.invalidateCategoriesCache()
	writeJSON(w, http.StatusOK, map[string]string{"message": "Kategori berhasil dihapus."})
}

func (a *API) AdminListOrders(w http.ResponseWriter, r *http.Request) {
	statusFilter := strings.TrimSpace(r.URL.Query().Get("status"))
	if statusFilter != "" && !models.ValidOrderStatuses[statusFilter] {
		writeError(w, http.StatusBadRequest, "INVALID_STATUS", "Filter status pesanan tidak valid.")
		return
	}
	orders, err := a.store.ListAllOrdersAdmin(r.Context(), statusFilter)
	if err != nil {
		a.handleInternalErr(w, "admin_list_orders", err)
		return
	}
	if orders == nil {
		orders = []models.Order{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": orders})
}

func (a *API) AdminGetOrder(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID pesanan tidak valid.")
		return
	}
	order, err := a.store.GetOrderAdmin(r.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Pesanan tidak ditemukan.")
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_get_order", err)
		return
	}
	writeJSON(w, http.StatusOK, order)
}

func (a *API) AdminSetOrderShipping(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID pesanan tidak valid.")
		return
	}
	var body struct {
		ShippingFeeIDR int64  `json:"shipping_fee_idr"`
		Note           string `json:"note"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if body.ShippingFeeIDR < 0 || body.ShippingFeeIDR > 10_000_000 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Ongkir tidak valid.")
		return
	}
	updated, err := a.store.UpdateOrderShippingAdmin(r.Context(), id, user.ID, user.Email, body.ShippingFeeIDR, strings.TrimSpace(body.Note))
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Pesanan tidak ditemukan.")
		return
	}
	if errors.Is(err, repository.ErrInvalidTransition) {
		writeError(w, http.StatusConflict, "INVALID_STATE", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_set_shipping", err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *API) AdminUpdateOrderStatus(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetAuthUser(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_ID", "ID pesanan tidak valid.")
		return
	}
	var body struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if !models.ValidOrderStatuses[body.Status] {
		writeError(w, http.StatusBadRequest, "INVALID_STATUS", "Status pesanan tidak dikenal.")
		return
	}
	updated, err := a.store.UpdateOrderStatusAdmin(r.Context(), id, user.ID, user.Email, body.Status, strings.TrimSpace(body.Note))
	if errors.Is(err, repository.ErrNotFound) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Pesanan tidak ditemukan.")
		return
	}
	if errors.Is(err, repository.ErrInvalidTransition) {
		writeError(w, http.StatusConflict, "INVALID_TRANSITION", err.Error())
		return
	}
	if err != nil {
		a.handleInternalErr(w, "admin_update_order_status", err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *API) AdminGetStoreSettings(w http.ResponseWriter, r *http.Request) {
	st, err := a.store.GetStoreSettings(r.Context())
	if err != nil {
		a.handleInternalErr(w, "admin_get_store_settings", err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (a *API) AdminUpdateStoreSettings(w http.ResponseWriter, r *http.Request) {
	var st models.StoreSettings
	if err := decodeJSON(r, &st); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if len(strings.TrimSpace(st.StoreName)) < 2 || len(st.StoreName) > 80 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Nama toko 2–80 karakter.")
		return
	}
	if st.ServiceRadiusKm <= 0 || st.ServiceRadiusKm > 200 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Radius layanan harus antara 0.1–200 km.")
		return
	}
	if st.BaseShippingFeeIDR < 0 || st.PerKmFeeIDR < 0 || st.ProvisionalShippingIDR < 0 {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Tarif ongkir tidak boleh negatif.")
		return
	}
	if st.Latitude != nil && st.Longitude != nil {
		if err := models.ValidateCoordinates(*st.Latitude, *st.Longitude); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_COORDINATES", err.Error())
			return
		}
	}
	st.PrimaryColor = models.ValidatePrimaryColorHex(st.PrimaryColor, "#0F4C46")
	if strings.TrimSpace(st.OperatingOpenTime) != "" && !models.ValidateOperatingTime(st.OperatingOpenTime) {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Format jam buka harus HH:MM (contoh 07:00).")
		return
	}
	if strings.TrimSpace(st.OperatingCloseTime) != "" && !models.ValidateOperatingTime(st.OperatingCloseTime) {
		writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Format jam tutup harus HH:MM (contoh 20:00).")
		return
	}
	if st.ProductGridColumnsMobile < 1 || st.ProductGridColumnsMobile > 3 {
		st.ProductGridColumnsMobile = 2
	}
	if st.ProductGridColumnsDesktop < 2 || st.ProductGridColumnsDesktop > 5 {
		st.ProductGridColumnsDesktop = 4
	}
	updated, err := a.store.UpdateStoreSettings(r.Context(), st)
	if err != nil {
		a.handleInternalErr(w, "admin_update_store_settings", err)
		return
	}
	a.invalidateStoreSettingsCache()
	writeJSON(w, http.StatusOK, updated)
}

func validateProductInput(p *models.Product) error {
	p.Name = strings.TrimSpace(p.Name)
	if len(p.Name) < 2 || len(p.Name) > 120 {
		return errors.New("nama produk harus 2–120 karakter")
	}
	p.Slug = strings.TrimSpace(p.Slug)
	if p.Slug == "" {
		p.Slug = slugify(p.Name)
	}
	if p.CostPriceIDR < 0 {
		return errors.New("harga modal tidak boleh negatif")
	}
	if len(p.Variants) > 0 {
		var minActivePrice int64
		hasActiveVariant := false
		for i := range p.Variants {
			v := &p.Variants[i]
			v.Name = strings.TrimSpace(v.Name)
			if v.Name == "" {
				return errors.New("nama varian tidak boleh kosong")
			}
			if v.PriceIDR <= 0 {
				return errors.New("harga varian harus lebih dari Rp0")
			}
			if v.CostPriceIDR < 0 {
				return errors.New("harga modal varian tidak boleh negatif")
			}
			if v.Stock < 0 {
				return errors.New("stok varian tidak boleh negatif")
			}
			if v.Active() {
				hasActiveVariant = true
				if minActivePrice == 0 || v.PriceIDR < minActivePrice {
					minActivePrice = v.PriceIDR
				}
			}
		}
		if hasActiveVariant && p.PriceIDR <= 0 {
			p.PriceIDR = minActivePrice
		}
	}
	if p.PriceIDR <= 0 {
		return errors.New("harga produk harus lebih dari Rp0")
	}
	if p.Stock < 0 {
		return errors.New("stok tidak boleh negatif")
	}
	p.Unit = strings.TrimSpace(p.Unit)
	if p.Unit == "" {
		p.Unit = "pcs"
	}
	return nil
}

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.ReplaceAll(s, " ", "-")
	return s
}

func (a *API) handleInternalErr(w http.ResponseWriter, op string, _ error) {
	// Jangan pernah membocorkan kredensial, detail query SQL, atau stack trace ke respons atau log sensitif.
	a.logger.Error("internal_server_error", "operation", op)
	writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Terjadi kesalahan pada server. Silakan coba lagi.")
}

func decodeJSON(r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20) // Maks 1 MB
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return errors.New("format payload JSON tidak valid")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}
