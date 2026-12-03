package repository

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"pasarlokal-api/internal/models"
)

var (
	ErrNotFound               = errors.New("data tidak ditemukan")
	ErrForbidden              = errors.New("akses ditolak")
	ErrInsufficientStock      = errors.New("stok produk tidak mencukupi")
	ErrInvalidTransition      = errors.New("perubahan status tidak diizinkan")
	ErrReviewNotEligible      = errors.New("ulasan hanya dapat diberikan setelah pesanan berisi produk ini berstatus selesai")
	ErrReviewAlreadySubmitted = errors.New("anda sudah memberikan ulasan untuk pembelian produk ini; ulasan tidak dapat diedit, beli produk ini lagi untuk memberi ulasan baru")
)

type Store interface {
	Ping(ctx context.Context) error
	GetStoreSettings(ctx context.Context) (models.StoreSettings, error)
	UpdateStoreSettings(ctx context.Context, s models.StoreSettings) (models.StoreSettings, error)

	ListCategories(ctx context.Context, includeInactive bool) ([]models.Category, error)
	CreateCategory(ctx context.Context, c models.Category) (models.Category, error)
	UpdateCategory(ctx context.Context, c models.Category) (models.Category, error)
	DeleteCategory(ctx context.Context, id uuid.UUID) error

	ListProducts(ctx context.Context, categorySlug, venueSlug, search string, includeInactive bool, limit, offset int) ([]models.Product, error)
	GetProductByID(ctx context.Context, id uuid.UUID, includeInactive bool) (models.Product, error)
	CreateProduct(ctx context.Context, p models.Product) (models.Product, error)
	UpdateProduct(ctx context.Context, p models.Product) (models.Product, error)
	DeleteProduct(ctx context.Context, id uuid.UUID) error

	UpsertProfile(ctx context.Context, id uuid.UUID, email, fullName string, isAdmin bool) (models.Profile, error)
	UpdateProfileInfo(ctx context.Context, id uuid.UUID, fullName, phone string) (models.Profile, error)
	DeleteAccountData(ctx context.Context, id uuid.UUID) error

	ListAddresses(ctx context.Context, userID uuid.UUID) ([]models.Address, error)
	CreateAddress(ctx context.Context, a models.Address) (models.Address, error)
	UpdateAddress(ctx context.Context, a models.Address) (models.Address, error)
	DeleteAddress(ctx context.Context, userID, addressID uuid.UUID) error

	GetProductsForQuote(ctx context.Context, items []models.CheckoutItemInput) (int64, error)
	CreateOrderTx(ctx context.Context, req models.CreateOrderRequest, userID uuid.UUID, userEmail string, routeDistKm *float64, shippingStatus, shippingNote string, shippingFeeIDR int64) (models.Order, error)
	ListBuyerOrders(ctx context.Context, userID uuid.UUID) ([]models.Order, error)
	GetBuyerOrder(ctx context.Context, userID, orderID uuid.UUID) (models.Order, error)
	CancelBuyerOrder(ctx context.Context, userID uuid.UUID, userEmail string, orderID uuid.UUID, reason string) (models.Order, error)

	ListAllOrdersAdmin(ctx context.Context, statusFilter string) ([]models.Order, error)
	GetOrderAdmin(ctx context.Context, orderID uuid.UUID) (models.Order, error)
	UpdateOrderShippingAdmin(ctx context.Context, orderID uuid.UUID, adminID uuid.UUID, adminEmail string, shippingFeeIDR int64, note string) (models.Order, error)
	UpdateOrderStatusAdmin(ctx context.Context, orderID uuid.UUID, adminID uuid.UUID, adminEmail, newStatus, note string) (models.Order, error)
	GetAdminDashboardSummary(ctx context.Context) (models.AdminDashboardSummary, error)

	ListProductReviews(ctx context.Context, productID uuid.UUID) (models.ProductReviewListResponse, error)
	GetProductReviewEligibility(ctx context.Context, productID, userID uuid.UUID) (models.ReviewEligibilityResponse, error)
	UpsertProductReview(ctx context.Context, productID, userID uuid.UUID, rating int, comment string, photos []string, preferredOrderID *uuid.UUID) (models.ProductReview, bool, error)
}

type PostgresStore struct {
	pool *pgxpool.Pool
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool}
}

func (s *PostgresStore) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

func (s *PostgresStore) GetStoreSettings(ctx context.Context) (models.StoreSettings, error) {
	var st models.StoreSettings
	var opDaysRaw []byte
	err := s.pool.QueryRow(ctx, `
		SELECT store_name, logo_text, COALESCE(logo_url, ''), primary_color, whatsapp_number,
		       store_address, regency_name, latitude, longitude, service_radius_km,
		       base_shipping_fee_idr, per_km_fee_idr, round_up_km, provisional_shipping_fee_idr,
		       COALESCE(operating_days, '["Senin","Selasa","Rabu","Kamis","Jumat","Sabtu","Minggu"]'::jsonb),
		       COALESCE(NULLIF(operating_open_time, ''), '07:00'),
		       COALESCE(NULLIF(operating_close_time, ''), '20:00'),
		       COALESCE(product_grid_columns_mobile, 2),
		       COALESCE(product_grid_columns_desktop, 4),
		       updated_at
		FROM store_settings WHERE id = 1
	`).Scan(
		&st.StoreName, &st.LogoText, &st.LogoURL, &st.PrimaryColor, &st.WhatsAppNumber,
		&st.StoreAddress, &st.RegencyName, &st.Latitude, &st.Longitude, &st.ServiceRadiusKm,
		&st.BaseShippingFeeIDR, &st.PerKmFeeIDR, &st.RoundUpKm, &st.ProvisionalShippingIDR,
		&opDaysRaw, &st.OperatingOpenTime, &st.OperatingCloseTime,
		&st.ProductGridColumnsMobile, &st.ProductGridColumnsDesktop,
		&st.UpdatedAt,
	)
	if err != nil {
		return st, err
	}
	if len(opDaysRaw) > 0 {
		_ = json.Unmarshal(opDaysRaw, &st.OperatingDays)
	}
	if len(st.OperatingDays) == 0 {
		st.OperatingDays = append([]string(nil), models.DefaultOperatingDays...)
	}
	if st.ProductGridColumnsMobile < 1 || st.ProductGridColumnsMobile > 3 {
		st.ProductGridColumnsMobile = 2
	}
	if st.ProductGridColumnsDesktop < 2 || st.ProductGridColumnsDesktop > 5 {
		st.ProductGridColumnsDesktop = 4
	}
	return st, nil
}

func (s *PostgresStore) UpdateStoreSettings(ctx context.Context, st models.StoreSettings) (models.StoreSettings, error) {
	opDays := st.OperatingDays
	if len(opDays) == 0 {
		opDays = models.DefaultOperatingDays
	}
	opDaysJSON, _ := json.Marshal(opDays)
	openTime := strings.TrimSpace(st.OperatingOpenTime)
	if !models.ValidateOperatingTime(openTime) {
		openTime = "07:00"
	}
	closeTime := strings.TrimSpace(st.OperatingCloseTime)
	if !models.ValidateOperatingTime(closeTime) {
		closeTime = "20:00"
	}
	mobileCols := st.ProductGridColumnsMobile
	if mobileCols < 1 || mobileCols > 3 {
		mobileCols = 2
	}
	desktopCols := st.ProductGridColumnsDesktop
	if desktopCols < 2 || desktopCols > 5 {
		desktopCols = 4
	}

	var opDaysRaw []byte
	err := s.pool.QueryRow(ctx, `
		UPDATE store_settings SET
			store_name = $1, logo_text = $2, logo_url = $3, primary_color = $4, whatsapp_number = $5,
			store_address = $6, regency_name = $7, latitude = $8, longitude = $9,
			service_radius_km = $10, base_shipping_fee_idr = $11, per_km_fee_idr = $12,
			round_up_km = $13, provisional_shipping_fee_idr = $14,
			operating_days = $15, operating_open_time = $16, operating_close_time = $17,
			product_grid_columns_mobile = $18, product_grid_columns_desktop = $19
		WHERE id = 1
		RETURNING store_name, logo_text, COALESCE(logo_url, ''), primary_color, whatsapp_number, store_address, regency_name,
		          latitude, longitude, service_radius_km, base_shipping_fee_idr, per_km_fee_idr,
		          round_up_km, provisional_shipping_fee_idr, operating_days, operating_open_time, operating_close_time,
		          product_grid_columns_mobile, product_grid_columns_desktop, updated_at
	`,
		st.StoreName, st.LogoText, strings.TrimSpace(st.LogoURL), st.PrimaryColor, st.WhatsAppNumber, st.StoreAddress, st.RegencyName,
		st.Latitude, st.Longitude, st.ServiceRadiusKm, st.BaseShippingFeeIDR, st.PerKmFeeIDR,
		st.RoundUpKm, st.ProvisionalShippingIDR, opDaysJSON, openTime, closeTime, mobileCols, desktopCols,
	).Scan(
		&st.StoreName, &st.LogoText, &st.LogoURL, &st.PrimaryColor, &st.WhatsAppNumber, &st.StoreAddress,
		&st.RegencyName, &st.Latitude, &st.Longitude, &st.ServiceRadiusKm,
		&st.BaseShippingFeeIDR, &st.PerKmFeeIDR, &st.RoundUpKm, &st.ProvisionalShippingIDR,
		&opDaysRaw, &st.OperatingOpenTime, &st.OperatingCloseTime,
		&st.ProductGridColumnsMobile, &st.ProductGridColumnsDesktop,
		&st.UpdatedAt,
	)
	if err == nil && len(opDaysRaw) > 0 {
		_ = json.Unmarshal(opDaysRaw, &st.OperatingDays)
	}
	return st, err
}

func (s *PostgresStore) ListCategories(ctx context.Context, includeInactive bool) ([]models.Category, error) {
	query := `SELECT id, name, slug, icon_name, COALESCE(NULLIF(venue_slug, ''), 'kios-sembako'), sort_order, is_active, created_at, updated_at FROM categories`
	if !includeInactive {
		query += ` WHERE is_active = TRUE`
	}
	query += ` ORDER BY sort_order ASC, name ASC`

	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.Category
	for rows.Next() {
		var c models.Category
		if err := rows.Scan(&c.ID, &c.Name, &c.Slug, &c.IconName, &c.VenueSlug, &c.SortOrder, &c.IsActive, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (s *PostgresStore) CreateCategory(ctx context.Context, c models.Category) (models.Category, error) {
	venueSlug := strings.TrimSpace(c.VenueSlug)
	if venueSlug == "" {
		venueSlug = "kios-sembako"
	}
	err := s.pool.QueryRow(ctx, `
		INSERT INTO categories (name, slug, icon_name, venue_slug, sort_order, is_active)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, name, slug, icon_name, venue_slug, sort_order, is_active, created_at, updated_at
	`, c.Name, c.Slug, c.IconName, venueSlug, c.SortOrder, c.IsActive).
		Scan(&c.ID, &c.Name, &c.Slug, &c.IconName, &c.VenueSlug, &c.SortOrder, &c.IsActive, &c.CreatedAt, &c.UpdatedAt)
	return c, err
}

func (s *PostgresStore) UpdateCategory(ctx context.Context, c models.Category) (models.Category, error) {
	venueSlug := strings.TrimSpace(c.VenueSlug)
	if venueSlug == "" {
		venueSlug = "kios-sembako"
	}
	err := s.pool.QueryRow(ctx, `
		UPDATE categories SET name = $2, slug = $3, icon_name = $4, venue_slug = $5, sort_order = $6, is_active = $7
		WHERE id = $1
		RETURNING id, name, slug, icon_name, venue_slug, sort_order, is_active, created_at, updated_at
	`, c.ID, c.Name, c.Slug, c.IconName, venueSlug, c.SortOrder, c.IsActive).
		Scan(&c.ID, &c.Name, &c.Slug, &c.IconName, &c.VenueSlug, &c.SortOrder, &c.IsActive, &c.CreatedAt, &c.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, ErrNotFound
	}
	return c, err
}

func (s *PostgresStore) DeleteCategory(ctx context.Context, id uuid.UUID) error {
	ct, err := s.pool.Exec(ctx, `DELETE FROM categories WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func syncProductFromVariants(p *models.Product) {
	if len(p.Variants) == 0 {
		return
	}
	totalStock := 0
	var minPrice int64
	var minCost int64
	activeCount := 0
	for i := range p.Variants {
		if p.Variants[i].Stock < 0 {
			p.Variants[i].Stock = 0
		}
		if p.Variants[i].Active() {
			activeCount++
			totalStock += p.Variants[i].Stock
			if minPrice == 0 || (p.Variants[i].PriceIDR > 0 && p.Variants[i].PriceIDR < minPrice) {
				minPrice = p.Variants[i].PriceIDR
				minCost = p.Variants[i].CostPriceIDR
			}
		}
	}
	if activeCount > 0 {
		p.Stock = totalStock
		if minPrice > 0 {
			p.PriceIDR = minPrice
		}
		if minCost > 0 {
			p.CostPriceIDR = minCost
		}
	}
}

func decodeVariantsJSON(raw []byte) []models.ProductVariant {
	if len(raw) == 0 {
		return nil
	}
	var out []models.ProductVariant
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil
	}
	return out
}

func activeVariantsFrom(variants []models.ProductVariant) []models.ProductVariant {
	var active []models.ProductVariant
	for _, v := range variants {
		if v.Active() {
			active = append(active, v)
		}
	}
	return active
}

func formatVariantDisplayLabel(groupName, variantName string) string {
	g := strings.TrimSpace(groupName)
	v := strings.TrimSpace(variantName)
	if g != "" && v != "" {
		return g + ": " + v
	}
	return v
}

func (s *PostgresStore) ListProducts(ctx context.Context, categorySlug, venueSlug, search string, includeInactive bool, limit, offset int) ([]models.Product, error) {
	var args []any
	var conds []string

	if !includeInactive {
		// Pembeli hanya melihat produk aktif dengan stok tersedia (> 0).
		conds = append(conds, `p.is_active = TRUE AND p.stock > 0`)
	}
	if categorySlug != "" {
		args = append(args, categorySlug)
		conds = append(conds, fmt.Sprintf(`c.slug = $%d`, len(args)))
	}
	if venueSlug != "" {
		args = append(args, venueSlug)
		conds = append(conds, fmt.Sprintf(`COALESCE(NULLIF(p.venue_slug, ''), c.venue_slug, 'kios-sembako') = $%d`, len(args)))
	}
	if search != "" {
		args = append(args, "%"+strings.TrimSpace(search)+"%")
		conds = append(conds, fmt.Sprintf(`(p.name ILIKE $%d OR p.description ILIKE $%d)`, len(args), len(args)))
	}

	whereClause := ""
	if len(conds) > 0 {
		whereClause = "WHERE " + strings.Join(conds, " AND ")
	}

	limitClause := ""
	if limit > 0 {
		args = append(args, limit)
		limitClause = fmt.Sprintf("LIMIT $%d", len(args))
		if offset > 0 {
			args = append(args, offset)
			limitClause += fmt.Sprintf(" OFFSET $%d", len(args))
		}
	} else if offset > 0 {
		args = append(args, offset)
		limitClause = fmt.Sprintf("OFFSET $%d", len(args))
	}

	// CTE base_products membatasi agregasi rating & penjualan hanya ke produk hasil filter/halaman agar tetap cepat pada ratusan ribu transaksi.
	query := fmt.Sprintf(`
		WITH base_products AS (
			SELECT p.id, p.category_id, COALESCE(c.name, '') AS category_name,
			       COALESCE(NULLIF(p.venue_slug, ''), c.venue_slug, 'kios-sembako') AS resolved_venue_slug,
			       p.name, p.slug, p.description,
			       p.price_idr, COALESCE(p.cost_price_idr, 0) AS cost_price_idr,
			       p.stock, p.unit, p.image_url,
			       COALESCE(p.estimated_delivery_text, '') AS estimated_delivery_text,
			       COALESCE(p.variant_group_name, '') AS variant_group_name,
			       COALESCE(p.variants, '[]'::jsonb) AS variants,
			       p.is_featured, p.is_active, p.created_at, p.updated_at
			FROM products p
			LEFT JOIN categories c ON c.id = p.category_id
			%s
			ORDER BY p.is_featured DESC, p.created_at DESC
			%s
		),
		rev AS (
			SELECT product_id,
			       ROUND(AVG(rating)::numeric, 1)::double precision AS avg_rating,
			       COUNT(*)::int AS review_count
			FROM product_reviews
			WHERE product_id IN (SELECT id FROM base_products)
			GROUP BY product_id
		),
		sales AS (
			SELECT oi.product_id,
			       SUM(oi.quantity)::int AS sold_count
			FROM order_items oi
			JOIN orders o ON o.id = oi.order_id
			WHERE o.status = 'selesai'
			  AND oi.product_id IN (SELECT id FROM base_products)
			GROUP BY oi.product_id
		)
		SELECT bp.id, bp.category_id, bp.category_name, bp.resolved_venue_slug,
		       bp.name, bp.slug, bp.description,
		       bp.price_idr, bp.cost_price_idr, bp.stock, bp.unit, bp.image_url,
		       bp.estimated_delivery_text, bp.variant_group_name, bp.variants,
		       bp.is_featured, bp.is_active,
		       COALESCE(rev.avg_rating, 0),
		       COALESCE(rev.review_count, 0),
		       COALESCE(sales.sold_count, 0),
		       bp.created_at, bp.updated_at
		FROM base_products bp
		LEFT JOIN rev ON rev.product_id = bp.id
		LEFT JOIN sales ON sales.product_id = bp.id
		ORDER BY bp.is_featured DESC, bp.created_at DESC
	`, whereClause, limitClause)

	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.Product
	for rows.Next() {
		var p models.Product
		var variantsRaw []byte
		if err := rows.Scan(
			&p.ID, &p.CategoryID, &p.CategoryName, &p.VenueSlug,
			&p.Name, &p.Slug, &p.Description,
			&p.PriceIDR, &p.CostPriceIDR, &p.Stock, &p.Unit, &p.ImageURL,
			&p.EstimatedDeliveryText, &p.VariantGroupName, &variantsRaw,
			&p.IsFeatured, &p.IsActive,
			&p.AvgRating, &p.ReviewCount, &p.SoldCount,
			&p.CreatedAt, &p.UpdatedAt,
		); err != nil {
			return nil, err
		}
		p.Variants = decodeVariantsJSON(variantsRaw)
		list = append(list, p)
	}
	return list, rows.Err()
}

func (s *PostgresStore) GetProductByID(ctx context.Context, id uuid.UUID, includeInactive bool) (models.Product, error) {
	query := `
		SELECT p.id, p.category_id, COALESCE(c.name, ''),
		       COALESCE(NULLIF(p.venue_slug, ''), c.venue_slug, 'kios-sembako'),
		       p.name, p.slug, p.description,
		       p.price_idr, COALESCE(p.cost_price_idr, 0), p.stock, p.unit, p.image_url,
		       COALESCE(p.estimated_delivery_text, ''), COALESCE(p.variant_group_name, ''),
		       COALESCE(p.variants, '[]'::jsonb), p.is_featured, p.is_active,
		       COALESCE(rev.avg_rating, 0),
		       COALESCE(rev.review_count, 0),
		       COALESCE(sales.sold_count, 0),
		       p.created_at, p.updated_at
		FROM products p
		LEFT JOIN categories c ON c.id = p.category_id
		LEFT JOIN (
			SELECT product_id,
			       ROUND(AVG(rating)::numeric, 1)::double precision AS avg_rating,
			       COUNT(*)::int AS review_count
			FROM product_reviews
			WHERE product_id = $1
			GROUP BY product_id
		) rev ON rev.product_id = p.id
		LEFT JOIN (
			SELECT oi.product_id,
			       SUM(oi.quantity)::int AS sold_count
			FROM order_items oi
			JOIN orders o ON o.id = oi.order_id
			WHERE oi.product_id = $1 AND o.status = 'selesai'
			GROUP BY oi.product_id
		) sales ON sales.product_id = p.id
		WHERE p.id = $1
	`
	if !includeInactive {
		query += ` AND p.is_active = TRUE`
	}
	var p models.Product
	var variantsRaw []byte
	err := s.pool.QueryRow(ctx, query, id).Scan(
		&p.ID, &p.CategoryID, &p.CategoryName, &p.VenueSlug,
		&p.Name, &p.Slug, &p.Description,
		&p.PriceIDR, &p.CostPriceIDR, &p.Stock, &p.Unit, &p.ImageURL,
		&p.EstimatedDeliveryText, &p.VariantGroupName, &variantsRaw,
		&p.IsFeatured, &p.IsActive,
		&p.AvgRating, &p.ReviewCount, &p.SoldCount,
		&p.CreatedAt, &p.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	if err == nil {
		p.Variants = decodeVariantsJSON(variantsRaw)
	}
	return p, err
}

func (s *PostgresStore) CreateProduct(ctx context.Context, p models.Product) (models.Product, error) {
	syncProductFromVariants(&p)
	variantsJSON, err := json.Marshal(p.Variants)
	if err != nil || p.Variants == nil {
		variantsJSON = []byte("[]")
	}
	var variantsRaw []byte
	err = s.pool.QueryRow(ctx, `
		INSERT INTO products (
			category_id, venue_slug, name, slug, description,
			price_idr, cost_price_idr, stock, unit, image_url,
			estimated_delivery_text, variant_group_name, variants, is_featured, is_active
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
		RETURNING id, category_id, venue_slug, name, slug, description,
		          price_idr, cost_price_idr, stock, unit, image_url,
		          estimated_delivery_text, variant_group_name, variants, is_featured, is_active, created_at, updated_at
	`,
		p.CategoryID, strings.TrimSpace(p.VenueSlug), p.Name, p.Slug, p.Description,
		p.PriceIDR, max(int64(0), p.CostPriceIDR), p.Stock, p.Unit, p.ImageURL,
		strings.TrimSpace(p.EstimatedDeliveryText), strings.TrimSpace(p.VariantGroupName),
		variantsJSON, p.IsFeatured, p.IsActive,
	).Scan(
		&p.ID, &p.CategoryID, &p.VenueSlug, &p.Name, &p.Slug, &p.Description,
		&p.PriceIDR, &p.CostPriceIDR, &p.Stock, &p.Unit, &p.ImageURL,
		&p.EstimatedDeliveryText, &p.VariantGroupName, &variantsRaw,
		&p.IsFeatured, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
	)
	if err == nil {
		p.Variants = decodeVariantsJSON(variantsRaw)
	}
	return p, err
}

func (s *PostgresStore) UpdateProduct(ctx context.Context, p models.Product) (models.Product, error) {
	syncProductFromVariants(&p)
	variantsJSON, err := json.Marshal(p.Variants)
	if err != nil || p.Variants == nil {
		variantsJSON = []byte("[]")
	}
	var variantsRaw []byte
	err = s.pool.QueryRow(ctx, `
		UPDATE products SET
			category_id = $2, venue_slug = $3, name = $4, slug = $5, description = $6,
			price_idr = $7, cost_price_idr = $8, stock = $9, unit = $10, image_url = $11,
			estimated_delivery_text = $12, variant_group_name = $13, variants = $14,
			is_featured = $15, is_active = $16
		WHERE id = $1
		RETURNING id, category_id, venue_slug, name, slug, description,
		          price_idr, cost_price_idr, stock, unit, image_url,
		          estimated_delivery_text, variant_group_name, variants, is_featured, is_active, created_at, updated_at
	`,
		p.ID, p.CategoryID, strings.TrimSpace(p.VenueSlug), p.Name, p.Slug, p.Description,
		p.PriceIDR, max(int64(0), p.CostPriceIDR), p.Stock, p.Unit, p.ImageURL,
		strings.TrimSpace(p.EstimatedDeliveryText), strings.TrimSpace(p.VariantGroupName),
		variantsJSON, p.IsFeatured, p.IsActive,
	).Scan(
		&p.ID, &p.CategoryID, &p.VenueSlug, &p.Name, &p.Slug, &p.Description,
		&p.PriceIDR, &p.CostPriceIDR, &p.Stock, &p.Unit, &p.ImageURL,
		&p.EstimatedDeliveryText, &p.VariantGroupName, &variantsRaw,
		&p.IsFeatured, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	if err == nil {
		p.Variants = decodeVariantsJSON(variantsRaw)
	}
	return p, err
}

func (s *PostgresStore) DeleteProduct(ctx context.Context, id uuid.UUID) error {
	// Jika produk sudah terpakai di order_items, nonaktifkan saja agar integritas riwayat pesanan terjaga.
	ct, err := s.pool.Exec(ctx, `
		DELETE FROM products WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM order_items WHERE product_id = $1)
	`, id)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		ct2, err2 := s.pool.Exec(ctx, `UPDATE products SET is_active = FALSE WHERE id = $1`, id)
		if err2 != nil {
			return err2
		}
		if ct2.RowsAffected() == 0 {
			return ErrNotFound
		}
	}
	return nil
}

func (s *PostgresStore) UpsertProfile(ctx context.Context, id uuid.UUID, email, fullName string, isAdmin bool) (models.Profile, error) {
	role := "buyer"
	if isAdmin {
		role = "admin"
	}
	var p models.Profile
	err := s.pool.QueryRow(ctx, `
		INSERT INTO profiles (id, email, full_name, role, is_deleted)
		VALUES ($1, $2, $3, $4, FALSE)
		ON CONFLICT (id) DO UPDATE SET
			email = EXCLUDED.email,
			role = EXCLUDED.role,
			is_deleted = FALSE,
			full_name = CASE WHEN profiles.full_name = '' THEN EXCLUDED.full_name ELSE profiles.full_name END
		RETURNING id, email, full_name, phone, role, created_at, updated_at
	`, id, email, fullName, role).
		Scan(&p.ID, &p.Email, &p.FullName, &p.Phone, &p.Role, &p.CreatedAt, &p.UpdatedAt)
	return p, err
}

func (s *PostgresStore) UpdateProfileInfo(ctx context.Context, id uuid.UUID, fullName, phone string) (models.Profile, error) {
	var p models.Profile
	err := s.pool.QueryRow(ctx, `
		UPDATE profiles SET full_name = $2, phone = $3 WHERE id = $1
		RETURNING id, email, full_name, phone, role, created_at, updated_at
	`, id, fullName, phone).
		Scan(&p.ID, &p.Email, &p.FullName, &p.Phone, &p.Role, &p.CreatedAt, &p.UpdatedAt)
	return p, err
}

// DeleteAccountData menghapus semua alamat tersimpan & menganonimkan data pribadi pembeli sesuai kebijakan privasi.
func (s *PostgresStore) DeleteAccountData(ctx context.Context, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM addresses WHERE user_id = $1`, id); err != nil {
		return err
	}
	anonEmail := fmt.Sprintf("deleted-%s@removed.local", id.String())
	if _, err := tx.Exec(ctx, `
		UPDATE profiles SET full_name = 'Pengguna Dihapus', phone = '', email = $2, is_deleted = TRUE
		WHERE id = $1
	`, id, anonEmail); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *PostgresStore) ListAddresses(ctx context.Context, userID uuid.UUID) ([]models.Address, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, user_id, label, recipient_name, phone, province, regency, district, village,
		       street_address, house_number, landmark, latitude, longitude, is_primary, created_at, updated_at
		FROM addresses WHERE user_id = $1
		ORDER BY is_primary DESC, updated_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.Address
	for rows.Next() {
		var a models.Address
		if err := rows.Scan(
			&a.ID, &a.UserID, &a.Label, &a.RecipientName, &a.Phone, &a.Province, &a.Regency,
			&a.District, &a.Village, &a.StreetAddress, &a.HouseNumber, &a.Landmark,
			&a.Latitude, &a.Longitude, &a.IsPrimary, &a.CreatedAt, &a.UpdatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, a)
	}
	return list, rows.Err()
}

func (s *PostgresStore) CreateAddress(ctx context.Context, a models.Address) (models.Address, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return a, err
	}
	defer tx.Rollback(ctx)

	if !a.IsPrimary {
		var hasPrimary bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM addresses WHERE user_id = $1 AND is_primary = TRUE)`, a.UserID).Scan(&hasPrimary); err != nil {
			return a, err
		}
		if !hasPrimary {
			a.IsPrimary = true
		}
	}
	if a.IsPrimary {
		if _, err := tx.Exec(ctx, `UPDATE addresses SET is_primary = FALSE WHERE user_id = $1 AND is_primary = TRUE`, a.UserID); err != nil {
			return a, err
		}
	}

	err = tx.QueryRow(ctx, `
		INSERT INTO addresses (
			user_id, label, recipient_name, phone, province, regency, district, village,
			street_address, house_number, landmark, latitude, longitude, is_primary
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
		RETURNING id, user_id, label, recipient_name, phone, province, regency, district, village,
		          street_address, house_number, landmark, latitude, longitude, is_primary, created_at, updated_at
	`,
		a.UserID, a.Label, a.RecipientName, a.Phone, a.Province, a.Regency, a.District, a.Village,
		a.StreetAddress, a.HouseNumber, a.Landmark, a.Latitude, a.Longitude, a.IsPrimary,
	).Scan(
		&a.ID, &a.UserID, &a.Label, &a.RecipientName, &a.Phone, &a.Province, &a.Regency,
		&a.District, &a.Village, &a.StreetAddress, &a.HouseNumber, &a.Landmark,
		&a.Latitude, &a.Longitude, &a.IsPrimary, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return a, err
	}
	return a, tx.Commit(ctx)
}

func (s *PostgresStore) UpdateAddress(ctx context.Context, a models.Address) (models.Address, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return a, err
	}
	defer tx.Rollback(ctx)

	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM addresses WHERE id = $1 AND user_id = $2)`, a.ID, a.UserID).Scan(&exists); err != nil {
		return a, err
	}
	if !exists {
		return a, ErrNotFound
	}

	if a.IsPrimary {
		if _, err := tx.Exec(ctx, `UPDATE addresses SET is_primary = FALSE WHERE user_id = $1 AND is_primary = TRUE`, a.UserID); err != nil {
			return a, err
		}
	}

	err = tx.QueryRow(ctx, `
		UPDATE addresses SET
			label = $3, recipient_name = $4, phone = $5, province = $6, regency = $7,
			district = $8, village = $9, street_address = $10, house_number = $11,
			landmark = $12, latitude = $13, longitude = $14, is_primary = $15
		WHERE id = $1 AND user_id = $2
		RETURNING id, user_id, label, recipient_name, phone, province, regency, district, village,
		          street_address, house_number, landmark, latitude, longitude, is_primary, created_at, updated_at
	`,
		a.ID, a.UserID, a.Label, a.RecipientName, a.Phone, a.Province, a.Regency, a.District,
		a.Village, a.StreetAddress, a.HouseNumber, a.Landmark, a.Latitude, a.Longitude, a.IsPrimary,
	).Scan(
		&a.ID, &a.UserID, &a.Label, &a.RecipientName, &a.Phone, &a.Province, &a.Regency,
		&a.District, &a.Village, &a.StreetAddress, &a.HouseNumber, &a.Landmark,
		&a.Latitude, &a.Longitude, &a.IsPrimary, &a.CreatedAt, &a.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, ErrNotFound
	}
	if err != nil {
		return a, err
	}

	if !a.IsPrimary {
		var hasPrimary bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM addresses WHERE user_id = $1 AND is_primary = TRUE)`, a.UserID).Scan(&hasPrimary); err != nil {
			return a, err
		}
		if !hasPrimary {
			_, err = tx.Exec(ctx, `UPDATE addresses SET is_primary = TRUE WHERE id = $1`, a.ID)
			if err != nil {
				return a, err
			}
			a.IsPrimary = true
		}
	}
	return a, tx.Commit(ctx)
}

func (s *PostgresStore) DeleteAddress(ctx context.Context, userID, addressID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var wasPrimary bool
	err = tx.QueryRow(ctx, `DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_primary`, addressID, userID).Scan(&wasPrimary)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	if wasPrimary {
		if _, err := tx.Exec(ctx, `
			UPDATE addresses
			SET is_primary = TRUE
			WHERE id = (
				SELECT id FROM addresses
				WHERE user_id = $1
				ORDER BY updated_at DESC, created_at DESC
				LIMIT 1
			)
		`, userID); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

type checkoutLineKey struct {
	productID uuid.UUID
	variantID string
}

func normalizeCheckoutItems(items []models.CheckoutItemInput) ([]models.CheckoutItemInput, []uuid.UUID, error) {
	qtyMap := make(map[checkoutLineKey]int, len(items))
	var orderedKeys []checkoutLineKey
	uniquePIDsMap := make(map[uuid.UUID]struct{}, len(items))
	var sortedPIDs []uuid.UUID

	for _, it := range items {
		if it.Quantity <= 0 {
			return nil, nil, fmt.Errorf("jumlah produk harus minimal 1")
		}
		key := checkoutLineKey{productID: it.ProductID, variantID: strings.TrimSpace(it.VariantID)}
		if _, exists := qtyMap[key]; !exists {
			orderedKeys = append(orderedKeys, key)
		}
		qtyMap[key] += it.Quantity
		if _, seen := uniquePIDsMap[it.ProductID]; !seen {
			uniquePIDsMap[it.ProductID] = struct{}{}
			sortedPIDs = append(sortedPIDs, it.ProductID)
		}
	}

	// Urutkan product_id agar penguncian FOR UPDATE selalu deterministik dan bebas deadlock.
	slices.SortFunc(sortedPIDs, func(a, b uuid.UUID) int {
		return strings.Compare(a.String(), b.String())
	})

	merged := make([]models.CheckoutItemInput, 0, len(orderedKeys))
	for _, k := range orderedKeys {
		merged = append(merged, models.CheckoutItemInput{
			ProductID: k.productID,
			VariantID: k.variantID,
			Quantity:  qtyMap[k],
		})
	}
	return merged, sortedPIDs, nil
}

func (s *PostgresStore) GetProductsForQuote(ctx context.Context, items []models.CheckoutItemInput) (int64, error) {
	merged, sortedPIDs, err := normalizeCheckoutItems(items)
	if err != nil {
		return 0, err
	}

	type quoteProd struct {
		name     string
		price    int64
		stock    int
		active   bool
		variants []models.ProductVariant
	}
	prodMap := make(map[uuid.UUID]*quoteProd, len(sortedPIDs))

	rows, err := s.pool.Query(ctx, `
		SELECT id, name, price_idr, stock, is_active, COALESCE(variants, '[]'::jsonb)
		FROM products
		WHERE id = ANY($1)
	`, sortedPIDs)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	for rows.Next() {
		var pid uuid.UUID
		var qp quoteProd
		var variantsRaw []byte
		if err := rows.Scan(&pid, &qp.name, &qp.price, &qp.stock, &qp.active, &variantsRaw); err != nil {
			return 0, err
		}
		qp.variants = decodeVariantsJSON(variantsRaw)
		prodMap[pid] = &qp
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}

	var subtotal int64
	for _, it := range merged {
		qp, ok := prodMap[it.ProductID]
		if !ok {
			return 0, ErrNotFound
		}
		if !qp.active {
			return 0, fmt.Errorf("produk %s tidak lagi aktif", qp.name)
		}
		activeVars := activeVariantsFrom(qp.variants)
		if it.VariantID != "" {
			matchedIdx := -1
			for i := range qp.variants {
				if qp.variants[i].ID == it.VariantID && qp.variants[i].Active() {
					matchedIdx = i
					break
				}
			}
			if matchedIdx == -1 {
				return 0, fmt.Errorf("%w: varian produk %s tidak tersedia", ErrInsufficientStock, qp.name)
			}
			if qp.variants[matchedIdx].Stock < it.Quantity {
				return 0, fmt.Errorf("%w: stok %s (%s) tersisa %d", ErrInsufficientStock, qp.name, qp.variants[matchedIdx].Name, qp.variants[matchedIdx].Stock)
			}
			qp.variants[matchedIdx].Stock -= it.Quantity
			subtotal += qp.variants[matchedIdx].PriceIDR * int64(it.Quantity)
		} else if len(activeVars) > 0 {
			matchedIdx := -1
			for i := range qp.variants {
				if qp.variants[i].Active() && qp.variants[i].Stock >= it.Quantity {
					matchedIdx = i
					break
				}
			}
			if matchedIdx == -1 {
				return 0, fmt.Errorf("%w: stok varian %s tidak mencukupi", ErrInsufficientStock, qp.name)
			}
			qp.variants[matchedIdx].Stock -= it.Quantity
			subtotal += qp.variants[matchedIdx].PriceIDR * int64(it.Quantity)
		} else {
			if qp.stock < it.Quantity {
				return 0, fmt.Errorf("%w: stok tersisa %d", ErrInsufficientStock, qp.stock)
			}
			qp.stock -= it.Quantity
			subtotal += qp.price * int64(it.Quantity)
		}
	}
	return subtotal, nil
}

// CreateOrderTx mengunci baris produk dengan FOR UPDATE secara terurut untuk menjamin bebas deadlock dan stok tidak negatif.
func (s *PostgresStore) CreateOrderTx(
	ctx context.Context,
	req models.CreateOrderRequest,
	userID uuid.UUID,
	userEmail string,
	routeDistKm *float64,
	shippingStatus, shippingNote string,
	shippingFeeIDR int64,
) (models.Order, error) {
	var order models.Order
	mergedItems, sortedPIDs, err := normalizeCheckoutItems(req.Items)
	if err != nil {
		return order, err
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return order, err
	}
	defer tx.Rollback(ctx)

	type lockedProd struct {
		name             string
		unit             string
		imageURL         string
		price            int64
		costPrice        int64
		stock            int
		active           bool
		variantGroupName string
		variants         []models.ProductVariant
		hasVariants      bool
	}
	locked := make(map[uuid.UUID]*lockedProd, len(sortedPIDs))

	// Kunci semua baris produk yang terlibat dalam urutan UUID deterministik (mencegah deadlock saat traffic tinggi).
	for _, pid := range sortedPIDs {
		var lp lockedProd
		var variantsRaw []byte
		err := tx.QueryRow(ctx, `
			SELECT name, unit, COALESCE(image_url, ''), price_idr, COALESCE(cost_price_idr, 0),
			       stock, is_active, COALESCE(variant_group_name, ''), COALESCE(variants, '[]'::jsonb)
			FROM products WHERE id = $1 FOR UPDATE
		`, pid).Scan(&lp.name, &lp.unit, &lp.imageURL, &lp.price, &lp.costPrice, &lp.stock, &lp.active, &lp.variantGroupName, &variantsRaw)
		if errors.Is(err, pgx.ErrNoRows) {
			return order, ErrNotFound
		}
		if err != nil {
			return order, err
		}
		if !lp.active {
			return order, fmt.Errorf("produk %s sedang tidak tersedia", lp.name)
		}
		lp.variants = decodeVariantsJSON(variantsRaw)
		lp.hasVariants = len(lp.variants) > 0
		locked[pid] = &lp
	}

	var subtotalIDR int64
	var snapshots []models.OrderItem

	for _, it := range mergedItems {
		lp := locked[it.ProductID]
		activeVars := activeVariantsFrom(lp.variants)

		var unitPrice int64
		var unitCost int64
		var resolvedVariantID string
		var variantNameSnapshot string

		if it.VariantID != "" {
			matchedIdx := -1
			for i := range lp.variants {
				if lp.variants[i].ID == it.VariantID && lp.variants[i].Active() {
					matchedIdx = i
					break
				}
			}
			if matchedIdx == -1 {
				return order, fmt.Errorf("%w: varian produk %s tidak tersedia", ErrInsufficientStock, lp.name)
			}
			if lp.variants[matchedIdx].Stock < it.Quantity {
				return order, fmt.Errorf("%w: stok %s (%s) tersisa %d", ErrInsufficientStock, lp.name, lp.variants[matchedIdx].Name, lp.variants[matchedIdx].Stock)
			}
			lp.variants[matchedIdx].Stock -= it.Quantity
			resolvedVariantID = lp.variants[matchedIdx].ID
			variantNameSnapshot = formatVariantDisplayLabel(lp.variantGroupName, lp.variants[matchedIdx].Name)
			unitPrice = lp.variants[matchedIdx].PriceIDR
			unitCost = lp.variants[matchedIdx].CostPriceIDR
			if unitCost <= 0 {
				unitCost = lp.costPrice
			}
		} else if len(activeVars) > 0 {
			matchedIdx := -1
			for i := range lp.variants {
				if lp.variants[i].Active() && lp.variants[i].Stock >= it.Quantity {
					matchedIdx = i
					break
				}
			}
			if matchedIdx == -1 {
				return order, fmt.Errorf("%w: stok varian %s tidak mencukupi", ErrInsufficientStock, lp.name)
			}
			lp.variants[matchedIdx].Stock -= it.Quantity
			resolvedVariantID = lp.variants[matchedIdx].ID
			variantNameSnapshot = formatVariantDisplayLabel(lp.variantGroupName, lp.variants[matchedIdx].Name)
			unitPrice = lp.variants[matchedIdx].PriceIDR
			unitCost = lp.variants[matchedIdx].CostPriceIDR
			if unitCost <= 0 {
				unitCost = lp.costPrice
			}
		} else {
			if lp.stock < it.Quantity {
				return order, fmt.Errorf("%w: stok %s tersisa %d", ErrInsufficientStock, lp.name, lp.stock)
			}
			lp.stock -= it.Quantity
			unitPrice = lp.price
			unitCost = lp.costPrice
		}

		lineSub := unitPrice * int64(it.Quantity)
		subtotalIDR += lineSub
		snapshots = append(snapshots, models.OrderItem{
			ProductID:            it.ProductID,
			VariantID:            resolvedVariantID,
			VariantNameSnapshot:  variantNameSnapshot,
			ProductNameSnapshot:  lp.name,
			ProductImageSnapshot: lp.imageURL,
			UnitSnapshot:         lp.unit,
			PriceIDRSnapshot:     unitPrice,
			CostPriceIDRSnapshot: unitCost,
			Quantity:             it.Quantity,
			SubtotalIDR:          lineSub,
		})
	}

	for _, pid := range sortedPIDs {
		lp := locked[pid]
		if lp.hasVariants {
			sumStock := 0
			hasActive := false
			for _, v := range lp.variants {
				if v.Active() {
					hasActive = true
					sumStock += max(0, v.Stock)
				}
			}
			if !hasActive {
				for _, v := range lp.variants {
					sumStock += max(0, v.Stock)
				}
			}
			variantsJSON, _ := json.Marshal(lp.variants)
			if _, err := tx.Exec(ctx, `UPDATE products SET stock = $2, variants = $3 WHERE id = $1`, pid, sumStock, variantsJSON); err != nil {
				return order, err
			}
		} else {
			if _, err := tx.Exec(ctx, `UPDATE products SET stock = $2 WHERE id = $1`, pid, lp.stock); err != nil {
				return order, err
			}
		}
	}

	totalCOD := subtotalIDR + shippingFeeIDR
	orderNumber := generateOrderNumber()

	err = tx.QueryRow(ctx, `
		INSERT INTO orders (
			order_number, user_id, status, recipient_name, recipient_phone,
			province, regency, district, village, street_address, house_number, landmark,
			latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
			subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22
		)
		RETURNING id, order_number, user_id, status, recipient_name, recipient_phone,
		          province, regency, district, village, street_address, house_number, landmark,
		          latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
		          subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed, cancel_reason, created_at, updated_at
	`,
		orderNumber, userID, models.OrderStatusMenungguKonfirmasi,
		strings.TrimSpace(req.RecipientName), strings.TrimSpace(req.Phone),
		strings.TrimSpace(req.Province), strings.TrimSpace(req.Regency),
		strings.TrimSpace(req.District), strings.TrimSpace(req.Village),
		strings.TrimSpace(req.StreetAddress), strings.TrimSpace(req.HouseNumber),
		strings.TrimSpace(req.Landmark), req.Latitude, req.Longitude,
		strings.TrimSpace(req.CourierNote), routeDistKm, shippingStatus, shippingNote,
		subtotalIDR, shippingFeeIDR, totalCOD, true,
	).Scan(
		&order.ID, &order.OrderNumber, &order.UserID, &order.Status, &order.RecipientName, &order.RecipientPhone,
		&order.Province, &order.Regency, &order.District, &order.Village, &order.StreetAddress,
		&order.HouseNumber, &order.Landmark, &order.Latitude, &order.Longitude, &order.CourierNote,
		&order.RouteDistanceKm, &order.ShippingStatus, &order.ShippingNote, &order.SubtotalIDR,
		&order.ShippingFeeIDR, &order.TotalCODIDR, &order.CODConfirmed, &order.CancelReason,
		&order.CreatedAt, &order.UpdatedAt,
	)
	if err != nil {
		return order, err
	}

	for i := range snapshots {
		snapshots[i].OrderID = order.ID
		err = tx.QueryRow(ctx, `
			INSERT INTO order_items (
				order_id, product_id, variant_id, variant_name_snapshot,
				product_name_snapshot, product_image_snapshot, unit_snapshot,
				price_idr_snapshot, cost_price_idr_snapshot, quantity, subtotal_idr
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
			RETURNING id
		`,
			order.ID, snapshots[i].ProductID, snapshots[i].VariantID, snapshots[i].VariantNameSnapshot,
			snapshots[i].ProductNameSnapshot, snapshots[i].ProductImageSnapshot, snapshots[i].UnitSnapshot,
			snapshots[i].PriceIDRSnapshot, max(int64(0), snapshots[i].CostPriceIDRSnapshot), snapshots[i].Quantity, snapshots[i].SubtotalIDR,
		).Scan(&snapshots[i].ID)
		if err != nil {
			return order, err
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO order_status_history (order_id, old_status, new_status, actor_id, actor_email, actor_role, note)
		VALUES ($1, '', $2, $3, $4, 'buyer', 'Pesanan COD dibuat oleh pembeli')
	`, order.ID, models.OrderStatusMenungguKonfirmasi, userID, userEmail); err != nil {
		return order, err
	}

	if err := tx.Commit(ctx); err != nil {
		return order, err
	}
	order.Items = snapshots
	return s.hydrateOrderDetails(ctx, order)
}

func (s *PostgresStore) ListBuyerOrders(ctx context.Context, userID uuid.UUID) ([]models.Order, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, order_number, user_id, status, recipient_name, recipient_phone,
		       province, regency, district, village, street_address, house_number, landmark,
		       latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
		       subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed, cancel_reason, created_at, updated_at
		FROM orders WHERE user_id = $1 ORDER BY created_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	orders, err := scanOrders(rows)
	rows.Close()
	if err != nil {
		return nil, err
	}
	return s.hydrateOrdersBatch(ctx, orders)
}

func (s *PostgresStore) GetBuyerOrder(ctx context.Context, userID, orderID uuid.UUID) (models.Order, error) {
	var o models.Order
	err := s.pool.QueryRow(ctx, `
		SELECT id, order_number, user_id, status, recipient_name, recipient_phone,
		       province, regency, district, village, street_address, house_number, landmark,
		       latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
		       subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed, cancel_reason, created_at, updated_at
		FROM orders WHERE id = $1 AND user_id = $2
	`, orderID, userID).Scan(
		&o.ID, &o.OrderNumber, &o.UserID, &o.Status, &o.RecipientName, &o.RecipientPhone,
		&o.Province, &o.Regency, &o.District, &o.Village, &o.StreetAddress, &o.HouseNumber,
		&o.Landmark, &o.Latitude, &o.Longitude, &o.CourierNote, &o.RouteDistanceKm,
		&o.ShippingStatus, &o.ShippingNote, &o.SubtotalIDR, &o.ShippingFeeIDR,
		&o.TotalCODIDR, &o.CODConfirmed, &o.CancelReason, &o.CreatedAt, &o.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return o, ErrNotFound
	}
	if err != nil {
		return o, err
	}
	return s.hydrateOrderDetails(ctx, o)
}

func (s *PostgresStore) CancelBuyerOrder(ctx context.Context, userID uuid.UUID, userEmail string, orderID uuid.UUID, reason string) (models.Order, error) {
	var o models.Order
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return o, err
	}
	defer tx.Rollback(ctx)

	var currentStatus string
	err = tx.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE`, orderID, userID).Scan(&currentStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return o, ErrNotFound
	}
	if err != nil {
		return o, err
	}

	if !models.BuyerCanCancelStatus[currentStatus] {
		return o, fmt.Errorf("%w: pesanan berstatus '%s' tidak dapat dibatalkan pembeli karena sudah mulai disiapkan atau dikirim", ErrInvalidTransition, currentStatus)
	}

	if err := restoreOrderStockTx(ctx, tx, orderID); err != nil {
		return o, err
	}

	if _, err := tx.Exec(ctx, `
		UPDATE orders SET status = $2, cancel_reason = $3 WHERE id = $1
	`, orderID, models.OrderStatusDibatalkan, reason); err != nil {
		return o, err
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO order_status_history (order_id, old_status, new_status, actor_id, actor_email, actor_role, note)
		VALUES ($1, $2, $3, $4, $5, 'buyer', $6)
	`, orderID, currentStatus, models.OrderStatusDibatalkan, userID, userEmail, reason); err != nil {
		return o, err
	}

	if err := tx.Commit(ctx); err != nil {
		return o, err
	}
	return s.GetBuyerOrder(ctx, userID, orderID)
}

func (s *PostgresStore) ListAllOrdersAdmin(ctx context.Context, statusFilter string) ([]models.Order, error) {
	var rows pgx.Rows
	var err error
	if statusFilter != "" {
		rows, err = s.pool.Query(ctx, `
			SELECT id, order_number, user_id, status, recipient_name, recipient_phone,
			       province, regency, district, village, street_address, house_number, landmark,
			       latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
			       subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed, cancel_reason, created_at, updated_at
			FROM orders WHERE status = $1 ORDER BY created_at DESC
		`, statusFilter)
	} else {
		rows, err = s.pool.Query(ctx, `
			SELECT id, order_number, user_id, status, recipient_name, recipient_phone,
			       province, regency, district, village, street_address, house_number, landmark,
			       latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
			       subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed, cancel_reason, created_at, updated_at
			FROM orders ORDER BY created_at DESC
		`)
	}
	if err != nil {
		return nil, err
	}
	orders, err := scanOrders(rows)
	rows.Close()
	if err != nil {
		return nil, err
	}
	return s.hydrateOrdersBatch(ctx, orders)
}

func (s *PostgresStore) GetOrderAdmin(ctx context.Context, orderID uuid.UUID) (models.Order, error) {
	var o models.Order
	err := s.pool.QueryRow(ctx, `
		SELECT id, order_number, user_id, status, recipient_name, recipient_phone,
		       province, regency, district, village, street_address, house_number, landmark,
		       latitude, longitude, courier_note, route_distance_km, shipping_status, shipping_note,
		       subtotal_idr, shipping_fee_idr, total_cod_idr, cod_confirmed, cancel_reason, created_at, updated_at
		FROM orders WHERE id = $1
	`, orderID).Scan(
		&o.ID, &o.OrderNumber, &o.UserID, &o.Status, &o.RecipientName, &o.RecipientPhone,
		&o.Province, &o.Regency, &o.District, &o.Village, &o.StreetAddress, &o.HouseNumber,
		&o.Landmark, &o.Latitude, &o.Longitude, &o.CourierNote, &o.RouteDistanceKm,
		&o.ShippingStatus, &o.ShippingNote, &o.SubtotalIDR, &o.ShippingFeeIDR,
		&o.TotalCODIDR, &o.CODConfirmed, &o.CancelReason, &o.CreatedAt, &o.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return o, ErrNotFound
	}
	if err != nil {
		return o, err
	}
	return s.hydrateOrderDetails(ctx, o)
}

func (s *PostgresStore) UpdateOrderShippingAdmin(ctx context.Context, orderID uuid.UUID, adminID uuid.UUID, adminEmail string, shippingFeeIDR int64, note string) (models.Order, error) {
	var o models.Order
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return o, err
	}
	defer tx.Rollback(ctx)

	var status string
	var subtotal int64
	err = tx.QueryRow(ctx, `SELECT status, subtotal_idr FROM orders WHERE id = $1 FOR UPDATE`, orderID).Scan(&status, &subtotal)
	if errors.Is(err, pgx.ErrNoRows) {
		return o, ErrNotFound
	}
	if err != nil {
		return o, err
	}
	if status != models.OrderStatusMenungguKonfirmasi {
		return o, fmt.Errorf("%w: ongkir final hanya dapat diubah sebelum pesanan dikonfirmasi", ErrInvalidTransition)
	}

	newTotal := subtotal + shippingFeeIDR
	if _, err := tx.Exec(ctx, `
		UPDATE orders SET shipping_fee_idr = $2, total_cod_idr = $3, shipping_status = $4, shipping_note = $5
		WHERE id = $1
	`, orderID, shippingFeeIDR, newTotal, models.ShippingStatusConfirmedByAdmin, note); err != nil {
		return o, err
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO order_status_history (order_id, old_status, new_status, actor_id, actor_email, actor_role, note)
		VALUES ($1, $2, $2, $3, $4, 'admin', $5)
	`, orderID, status, adminID, adminEmail, fmt.Sprintf("Admin menetapkan ongkir final Rp%d (%s)", shippingFeeIDR, note)); err != nil {
		return o, err
	}

	if err := tx.Commit(ctx); err != nil {
		return o, err
	}
	return s.GetOrderAdmin(ctx, orderID)
}

func (s *PostgresStore) UpdateOrderStatusAdmin(ctx context.Context, orderID uuid.UUID, adminID uuid.UUID, adminEmail, newStatus, note string) (models.Order, error) {
	var o models.Order
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return o, err
	}
	defer tx.Rollback(ctx)

	var oldStatus, shippingStatus string
	err = tx.QueryRow(ctx, `SELECT status, shipping_status FROM orders WHERE id = $1 FOR UPDATE`, orderID).Scan(&oldStatus, &shippingStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return o, ErrNotFound
	}
	if err != nil {
		return o, err
	}

	if oldStatus == models.OrderStatusSelesai || oldStatus == models.OrderStatusDibatalkan {
		return o, fmt.Errorf("%w: pesanan sudah berstatus akhir (%s)", ErrInvalidTransition, oldStatus)
	}

	if newStatus == models.OrderStatusDikonfirmasi && shippingStatus == models.ShippingStatusPendingConfirmation {
		// Tandai ongkir sudah final ketika admin mengonfirmasi pesanan
		if _, err := tx.Exec(ctx, `UPDATE orders SET shipping_status = $2 WHERE id = $1`, orderID, models.ShippingStatusConfirmedByAdmin); err != nil {
			return o, err
		}
	}

	if newStatus == models.OrderStatusDibatalkan {
		if err := restoreOrderStockTx(ctx, tx, orderID); err != nil {
			return o, err
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = $2, cancel_reason = $3 WHERE id = $1`, orderID, newStatus, note); err != nil {
			return o, err
		}
	} else {
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = $2 WHERE id = $1`, orderID, newStatus); err != nil {
			return o, err
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO order_status_history (order_id, old_status, new_status, actor_id, actor_email, actor_role, note)
		VALUES ($1, $2, $3, $4, $5, 'admin', $6)
	`, orderID, oldStatus, newStatus, adminID, adminEmail, note); err != nil {
		return o, err
	}

	if err := tx.Commit(ctx); err != nil {
		return o, err
	}
	return s.GetOrderAdmin(ctx, orderID)
}

func (s *PostgresStore) GetAdminDashboardSummary(ctx context.Context) (models.AdminDashboardSummary, error) {
	var sum models.AdminDashboardSummary
	err := s.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM orders WHERE status = 'menunggu_konfirmasi'),
			(SELECT COUNT(*) FROM orders WHERE status IN ('dikonfirmasi', 'disiapkan', 'dalam_pengantaran')),
			(SELECT COALESCE(SUM(total_cod_idr), 0) FROM orders WHERE status = 'selesai'),
			(SELECT COALESCE(SUM((oi.price_idr_snapshot - CASE WHEN oi.cost_price_idr_snapshot > 0 THEN oi.cost_price_idr_snapshot ELSE COALESCE(p.cost_price_idr, 0) END) * oi.quantity), 0)
			 FROM order_items oi
			 JOIN orders o ON o.id = oi.order_id
			 LEFT JOIN products p ON p.id = oi.product_id
			 WHERE o.status = 'selesai'),
			(SELECT COUNT(*) FROM products WHERE is_active = TRUE AND stock <= 5)
	`).Scan(&sum.PendingOrdersCount, &sum.ActiveOrdersCount, &sum.CompletedSalesIDR, &sum.CompletedProfitIDR, &sum.LowStockCount)
	return sum, err
}

func (s *PostgresStore) hydrateOrdersBatch(ctx context.Context, orders []models.Order) ([]models.Order, error) {
	if len(orders) == 0 {
		return orders, nil
	}

	orderIDs := make([]uuid.UUID, len(orders))
	idxMap := make(map[uuid.UUID]int, len(orders))
	for i := range orders {
		orderIDs[i] = orders[i].ID
		idxMap[orders[i].ID] = i
		orders[i].Items = []models.OrderItem{}
		orders[i].History = []models.OrderStatusHistory{}
	}

	itemRows, err := s.pool.Query(ctx, `
		SELECT oi.id, oi.order_id, oi.product_id,
		       COALESCE(oi.variant_id, ''), COALESCE(oi.variant_name_snapshot, ''),
		       oi.product_name_snapshot,
		       COALESCE(NULLIF(oi.product_image_snapshot, ''), p.image_url, ''),
		       oi.unit_snapshot, oi.price_idr_snapshot, COALESCE(oi.cost_price_idr_snapshot, 0),
		       oi.quantity, oi.subtotal_idr
		FROM order_items oi
		LEFT JOIN products p ON p.id = oi.product_id
		WHERE oi.order_id = ANY($1)
		ORDER BY oi.order_id ASC, oi.id ASC
	`, orderIDs)
	if err != nil {
		return orders, err
	}
	for itemRows.Next() {
		var it models.OrderItem
		if err := itemRows.Scan(
			&it.ID, &it.OrderID, &it.ProductID,
			&it.VariantID, &it.VariantNameSnapshot,
			&it.ProductNameSnapshot, &it.ProductImageSnapshot,
			&it.UnitSnapshot, &it.PriceIDRSnapshot, &it.CostPriceIDRSnapshot,
			&it.Quantity, &it.SubtotalIDR,
		); err != nil {
			itemRows.Close()
			return orders, err
		}
		if idx, ok := idxMap[it.OrderID]; ok {
			orders[idx].Items = append(orders[idx].Items, it)
		}
	}
	if err := itemRows.Err(); err != nil {
		itemRows.Close()
		return orders, err
	}
	itemRows.Close()

	histRows, err := s.pool.Query(ctx, `
		SELECT id, order_id, old_status, new_status, actor_email, actor_role, note, created_at
		FROM order_status_history
		WHERE order_id = ANY($1)
		ORDER BY order_id ASC, created_at ASC
	`, orderIDs)
	if err != nil {
		return orders, err
	}
	for histRows.Next() {
		var h models.OrderStatusHistory
		if err := histRows.Scan(&h.ID, &h.OrderID, &h.OldStatus, &h.NewStatus, &h.ActorEmail, &h.ActorRole, &h.Note, &h.CreatedAt); err != nil {
			histRows.Close()
			return orders, err
		}
		if idx, ok := idxMap[h.OrderID]; ok {
			orders[idx].History = append(orders[idx].History, h)
		}
	}
	err = histRows.Err()
	histRows.Close()
	return orders, err
}

func (s *PostgresStore) hydrateOrderDetails(ctx context.Context, o models.Order) (models.Order, error) {
	batch, err := s.hydrateOrdersBatch(ctx, []models.Order{o})
	if err != nil {
		return o, err
	}
	return batch[0], nil
}

func scanOrders(rows pgx.Rows) ([]models.Order, error) {
	var list []models.Order
	for rows.Next() {
		var o models.Order
		if err := rows.Scan(
			&o.ID, &o.OrderNumber, &o.UserID, &o.Status, &o.RecipientName, &o.RecipientPhone,
			&o.Province, &o.Regency, &o.District, &o.Village, &o.StreetAddress, &o.HouseNumber,
			&o.Landmark, &o.Latitude, &o.Longitude, &o.CourierNote, &o.RouteDistanceKm,
			&o.ShippingStatus, &o.ShippingNote, &o.SubtotalIDR, &o.ShippingFeeIDR,
			&o.TotalCODIDR, &o.CODConfirmed, &o.CancelReason, &o.CreatedAt, &o.UpdatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, o)
	}
	return list, rows.Err()
}

func restoreOrderStockTx(ctx context.Context, tx pgx.Tx, orderID uuid.UUID) error {
	rows, err := tx.Query(ctx, `SELECT product_id, COALESCE(variant_id, ''), quantity FROM order_items WHERE order_id = $1`, orderID)
	if err != nil {
		return err
	}
	type restoreItem struct {
		pid       uuid.UUID
		variantID string
		qty       int
	}
	var items []restoreItem
	seenPIDs := make(map[uuid.UUID]struct{})
	var sortedPIDs []uuid.UUID
	for rows.Next() {
		var r restoreItem
		if err := rows.Scan(&r.pid, &r.variantID, &r.qty); err != nil {
			rows.Close()
			return err
		}
		items = append(items, r)
		if _, ok := seenPIDs[r.pid]; !ok {
			seenPIDs[r.pid] = struct{}{}
			sortedPIDs = append(sortedPIDs, r.pid)
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()

	if len(sortedPIDs) == 0 {
		return nil
	}

	slices.SortFunc(sortedPIDs, func(a, b uuid.UUID) int {
		return strings.Compare(a.String(), b.String())
	})

	byProduct := make(map[uuid.UUID][]restoreItem, len(sortedPIDs))
	for _, it := range items {
		byProduct[it.pid] = append(byProduct[it.pid], it)
	}

	for _, pid := range sortedPIDs {
		var stock int
		var variantsRaw []byte
		err := tx.QueryRow(ctx, `SELECT stock, COALESCE(variants, '[]'::jsonb) FROM products WHERE id = $1 FOR UPDATE`, pid).Scan(&stock, &variantsRaw)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}

		variants := decodeVariantsJSON(variantsRaw)
		restores := byProduct[pid]
		if len(variants) > 0 {
			for _, r := range restores {
				matched := false
				if r.variantID != "" {
					for i := range variants {
						if variants[i].ID == r.variantID {
							variants[i].Stock += r.qty
							matched = true
							break
						}
					}
				}
				if !matched {
					for i := range variants {
						if variants[i].Active() {
							variants[i].Stock += r.qty
							matched = true
							break
						}
					}
					if !matched {
						variants[0].Stock += r.qty
					}
				}
			}
			sumStock := 0
			hasActive := false
			for _, v := range variants {
				if v.Active() {
					hasActive = true
					sumStock += max(0, v.Stock)
				}
			}
			if !hasActive {
				for _, v := range variants {
					sumStock += max(0, v.Stock)
				}
			}
			variantsJSON, _ := json.Marshal(variants)
			if _, err := tx.Exec(ctx, `UPDATE products SET stock = $2, variants = $3 WHERE id = $1`, pid, sumStock, variantsJSON); err != nil {
				return err
			}
		} else {
			addTotal := 0
			for _, r := range restores {
				addTotal += r.qty
			}
			if _, err := tx.Exec(ctx, `UPDATE products SET stock = stock + $2 WHERE id = $1`, pid, addTotal); err != nil {
				return err
			}
		}
	}
	return nil
}

func generateOrderNumber() string {
	b := make([]byte, 3)
	_, _ = rand.Read(b)
	return fmt.Sprintf("PL-%s-%s", time.Now().Format("060102"), strings.ToUpper(hex.EncodeToString(b)))
}

func decodePhotosJSON(raw []byte) []string {
	if len(raw) == 0 {
		return nil
	}
	var out []string
	if err := json.Unmarshal(raw, &out); err != nil || len(out) == 0 {
		return nil
	}
	return out
}

func (s *PostgresStore) ListProductReviews(ctx context.Context, productID uuid.UUID) (models.ProductReviewListResponse, error) {
	resp := models.ProductReviewListResponse{
		Summary: models.ProductReviewSummary{
			RatingCounts: map[string]int{"5": 0, "4": 0, "3": 0, "2": 0, "1": 0},
		},
		Items: []models.ProductReview{},
	}

	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1 AND is_active = TRUE)`, productID).Scan(&exists); err != nil {
		return resp, err
	}
	if !exists {
		return resp, ErrNotFound
	}

	rows, err := s.pool.Query(ctx, `
		SELECT r.id, r.product_id, r.order_id,
		       COALESCE(NULLIF(TRIM(pr.full_name), ''), 'Pelanggan Lokal'),
		       r.rating, r.comment, COALESCE(r.photos, '[]'::jsonb), r.created_at, r.updated_at
		FROM product_reviews r
		JOIN profiles pr ON pr.id = r.user_id
		WHERE r.product_id = $1
		ORDER BY r.created_at DESC
	`, productID)
	if err != nil {
		return resp, err
	}
	defer rows.Close()

	var sum int
	for rows.Next() {
		var rev models.ProductReview
		var photosRaw []byte
		if err := rows.Scan(&rev.ID, &rev.ProductID, &rev.OrderID, &rev.ReviewerName, &rev.Rating, &rev.Comment, &photosRaw, &rev.CreatedAt, &rev.UpdatedAt); err != nil {
			return resp, err
		}
		rev.Photos = decodePhotosJSON(photosRaw)
		rev.VerifiedPurchase = true
		resp.Items = append(resp.Items, rev)
		sum += rev.Rating
		key := fmt.Sprintf("%d", rev.Rating)
		resp.Summary.RatingCounts[key]++
	}
	if err := rows.Err(); err != nil {
		return resp, err
	}
	resp.Summary.TotalReviews = len(resp.Items)
	if resp.Summary.TotalReviews > 0 {
		avg := float64(sum) / float64(resp.Summary.TotalReviews)
		resp.Summary.AverageRating = float64(int(avg*10+0.5)) / 10
	}
	return resp, nil
}

func (s *PostgresStore) GetProductReviewEligibility(ctx context.Context, productID, userID uuid.UUID) (models.ReviewEligibilityResponse, error) {
	var resp models.ReviewEligibilityResponse
	var anyCompletedOrderID uuid.UUID
	err := s.pool.QueryRow(ctx, `
		SELECT o.id
		FROM orders o
		JOIN order_items oi ON oi.order_id = o.id
		WHERE o.user_id = $1 AND o.status = 'selesai' AND oi.product_id = $2
		ORDER BY o.updated_at DESC
		LIMIT 1
	`, userID, productID).Scan(&anyCompletedOrderID)
	if errors.Is(err, pgx.ErrNoRows) {
		resp.CanReview = false
		resp.HasCompletedOrder = false
		resp.Reason = "Testimoni hanya dapat ditulis setelah Anda menerima pesanan yang berisi produk ini (status Selesai)."
		return resp, nil
	}
	if err != nil {
		return resp, err
	}

	resp.HasCompletedOrder = true

	var rev models.ProductReview
	var photosRaw []byte
	err = s.pool.QueryRow(ctx, `
		SELECT r.id, r.product_id, r.order_id,
		       COALESCE(NULLIF(TRIM(pr.full_name), ''), 'Pelanggan Lokal'),
		       r.rating, r.comment, COALESCE(r.photos, '[]'::jsonb), r.created_at, r.updated_at
		FROM product_reviews r
		JOIN profiles pr ON pr.id = r.user_id
		WHERE r.product_id = $1 AND r.user_id = $2
		ORDER BY r.created_at DESC
		LIMIT 1
	`, productID, userID).Scan(&rev.ID, &rev.ProductID, &rev.OrderID, &rev.ReviewerName, &rev.Rating, &rev.Comment, &photosRaw, &rev.CreatedAt, &rev.UpdatedAt)
	if err == nil {
		rev.Photos = decodePhotosJSON(photosRaw)
		rev.VerifiedPurchase = true
		resp.ExistingReview = &rev
		resp.AlreadyReviewed = true
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return resp, err
	}

	var unreviewedOrderID uuid.UUID
	err = s.pool.QueryRow(ctx, `
		SELECT o.id
		FROM orders o
		JOIN order_items oi ON oi.order_id = o.id
		WHERE o.user_id = $1
		  AND o.status = 'selesai'
		  AND oi.product_id = $2
		  AND NOT EXISTS (
			  SELECT 1 FROM product_reviews r2
			  WHERE r2.product_id = $2 AND r2.user_id = $1 AND r2.order_id = o.id
		  )
		ORDER BY o.created_at ASC
		LIMIT 1
	`, userID, productID).Scan(&unreviewedOrderID)
	if errors.Is(err, pgx.ErrNoRows) {
		resp.CanReview = false
		resp.Reason = "Anda sudah memberikan ulasan untuk pembelian produk ini. Ulasan tidak dapat diedit, kecuali Anda membeli produk ini lagi dan pesanan selesai."
		return resp, nil
	}
	if err != nil {
		return resp, err
	}

	resp.CanReview = true
	return resp, nil
}

func (s *PostgresStore) UpsertProductReview(ctx context.Context, productID, userID uuid.UUID, rating int, comment string, photos []string, preferredOrderID *uuid.UUID) (models.ProductReview, bool, error) {
	var rev models.ProductReview

	var prodExists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1 AND is_active = TRUE)`, productID).Scan(&prodExists); err != nil {
		return rev, false, err
	}
	if !prodExists {
		return rev, false, ErrNotFound
	}

	var targetOrderID uuid.UUID
	if preferredOrderID != nil && *preferredOrderID != uuid.Nil {
		var completedMatch bool
		err := s.pool.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1
				FROM orders o
				JOIN order_items oi ON oi.order_id = o.id
				WHERE o.id = $1 AND o.user_id = $2 AND o.status = 'selesai' AND oi.product_id = $3
			)
		`, *preferredOrderID, userID, productID).Scan(&completedMatch)
		if err != nil {
			return rev, false, err
		}
		if !completedMatch {
			return rev, false, ErrReviewNotEligible
		}
		var alreadyForOrder bool
		err = s.pool.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM product_reviews
				WHERE product_id = $1 AND user_id = $2 AND order_id = $3
			)
		`, productID, userID, *preferredOrderID).Scan(&alreadyForOrder)
		if err != nil {
			return rev, false, err
		}
		if alreadyForOrder {
			return rev, false, ErrReviewAlreadySubmitted
		}
		targetOrderID = *preferredOrderID
	} else {
		var hasCompleted bool
		if err := s.pool.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1
				FROM orders o
				JOIN order_items oi ON oi.order_id = o.id
				WHERE o.user_id = $1 AND o.status = 'selesai' AND oi.product_id = $2
			)
		`, userID, productID).Scan(&hasCompleted); err != nil {
			return rev, false, err
		}
		if !hasCompleted {
			return rev, false, ErrReviewNotEligible
		}

		err := s.pool.QueryRow(ctx, `
			SELECT o.id
			FROM orders o
			JOIN order_items oi ON oi.order_id = o.id
			WHERE o.user_id = $1
			  AND o.status = 'selesai'
			  AND oi.product_id = $2
			  AND NOT EXISTS (
				  SELECT 1 FROM product_reviews r2
				  WHERE r2.product_id = $2 AND r2.user_id = $1 AND r2.order_id = o.id
			  )
			ORDER BY o.created_at ASC
			LIMIT 1
		`, userID, productID).Scan(&targetOrderID)
		if errors.Is(err, pgx.ErrNoRows) {
			return rev, false, ErrReviewAlreadySubmitted
		}
		if err != nil {
			return rev, false, err
		}
	}

	photosJSON, err := json.Marshal(photos)
	if err != nil || photos == nil {
		photosJSON = []byte("[]")
	}
	var photosRaw []byte
	err = s.pool.QueryRow(ctx, `
		INSERT INTO product_reviews (product_id, user_id, order_id, rating, comment, photos)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, product_id, order_id, rating, comment, photos, created_at, updated_at
	`, productID, userID, targetOrderID, rating, strings.TrimSpace(comment), photosJSON).
		Scan(&rev.ID, &rev.ProductID, &rev.OrderID, &rev.Rating, &rev.Comment, &photosRaw, &rev.CreatedAt, &rev.UpdatedAt)
	if err != nil {
		return rev, false, err
	}
	rev.Photos = decodePhotosJSON(photosRaw)

	_ = s.pool.QueryRow(ctx, `
		SELECT COALESCE(NULLIF(TRIM(full_name), ''), 'Pelanggan Lokal')
		FROM profiles WHERE id = $1
	`, userID).Scan(&rev.ReviewerName)
	rev.VerifiedPurchase = true
	return rev, true, nil
}
