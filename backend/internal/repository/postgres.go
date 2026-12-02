package repository

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"pasarlokal-api/internal/models"
)

var (
	ErrNotFound          = errors.New("data tidak ditemukan")
	ErrForbidden         = errors.New("akses ditolak")
	ErrInsufficientStock = errors.New("stok produk tidak mencukupi")
	ErrInvalidTransition = errors.New("perubahan status tidak diizinkan")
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

	ListProducts(ctx context.Context, categorySlug, search string, includeInactive bool) ([]models.Product, error)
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
	UpsertProductReview(ctx context.Context, productID, userID uuid.UUID, rating int, comment string) (models.ProductReview, bool, error)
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
	err := s.pool.QueryRow(ctx, `
		SELECT store_name, logo_text, primary_color, whatsapp_number, store_address, regency_name,
		       latitude, longitude, service_radius_km, base_shipping_fee_idr, per_km_fee_idr,
		       round_up_km, provisional_shipping_fee_idr, updated_at
		FROM store_settings WHERE id = 1
	`).Scan(
		&st.StoreName, &st.LogoText, &st.PrimaryColor, &st.WhatsAppNumber, &st.StoreAddress,
		&st.RegencyName, &st.Latitude, &st.Longitude, &st.ServiceRadiusKm,
		&st.BaseShippingFeeIDR, &st.PerKmFeeIDR, &st.RoundUpKm, &st.ProvisionalShippingIDR, &st.UpdatedAt,
	)
	return st, err
}

func (s *PostgresStore) UpdateStoreSettings(ctx context.Context, st models.StoreSettings) (models.StoreSettings, error) {
	err := s.pool.QueryRow(ctx, `
		UPDATE store_settings SET
			store_name = $1, logo_text = $2, primary_color = $3, whatsapp_number = $4,
			store_address = $5, regency_name = $6, latitude = $7, longitude = $8,
			service_radius_km = $9, base_shipping_fee_idr = $10, per_km_fee_idr = $11,
			round_up_km = $12, provisional_shipping_fee_idr = $13
		WHERE id = 1
		RETURNING store_name, logo_text, primary_color, whatsapp_number, store_address, regency_name,
		          latitude, longitude, service_radius_km, base_shipping_fee_idr, per_km_fee_idr,
		          round_up_km, provisional_shipping_fee_idr, updated_at
	`,
		st.StoreName, st.LogoText, st.PrimaryColor, st.WhatsAppNumber, st.StoreAddress, st.RegencyName,
		st.Latitude, st.Longitude, st.ServiceRadiusKm, st.BaseShippingFeeIDR, st.PerKmFeeIDR,
		st.RoundUpKm, st.ProvisionalShippingIDR,
	).Scan(
		&st.StoreName, &st.LogoText, &st.PrimaryColor, &st.WhatsAppNumber, &st.StoreAddress,
		&st.RegencyName, &st.Latitude, &st.Longitude, &st.ServiceRadiusKm,
		&st.BaseShippingFeeIDR, &st.PerKmFeeIDR, &st.RoundUpKm, &st.ProvisionalShippingIDR, &st.UpdatedAt,
	)
	return st, err
}

func (s *PostgresStore) ListCategories(ctx context.Context, includeInactive bool) ([]models.Category, error) {
	query := `SELECT id, name, slug, icon_name, sort_order, is_active, created_at, updated_at FROM categories`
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
		if err := rows.Scan(&c.ID, &c.Name, &c.Slug, &c.IconName, &c.SortOrder, &c.IsActive, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (s *PostgresStore) CreateCategory(ctx context.Context, c models.Category) (models.Category, error) {
	err := s.pool.QueryRow(ctx, `
		INSERT INTO categories (name, slug, icon_name, sort_order, is_active)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, name, slug, icon_name, sort_order, is_active, created_at, updated_at
	`, c.Name, c.Slug, c.IconName, c.SortOrder, c.IsActive).
		Scan(&c.ID, &c.Name, &c.Slug, &c.IconName, &c.SortOrder, &c.IsActive, &c.CreatedAt, &c.UpdatedAt)
	return c, err
}

func (s *PostgresStore) UpdateCategory(ctx context.Context, c models.Category) (models.Category, error) {
	err := s.pool.QueryRow(ctx, `
		UPDATE categories SET name = $2, slug = $3, icon_name = $4, sort_order = $5, is_active = $6
		WHERE id = $1
		RETURNING id, name, slug, icon_name, sort_order, is_active, created_at, updated_at
	`, c.ID, c.Name, c.Slug, c.IconName, c.SortOrder, c.IsActive).
		Scan(&c.ID, &c.Name, &c.Slug, &c.IconName, &c.SortOrder, &c.IsActive, &c.CreatedAt, &c.UpdatedAt)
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

func (s *PostgresStore) ListProducts(ctx context.Context, categorySlug, search string, includeInactive bool) ([]models.Product, error) {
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
	if search != "" {
		args = append(args, "%"+strings.TrimSpace(search)+"%")
		conds = append(conds, fmt.Sprintf(`(p.name ILIKE $%d OR p.description ILIKE $%d)`, len(args), len(args)))
	}

	whereClause := ""
	if len(conds) > 0 {
		whereClause = "WHERE " + strings.Join(conds, " AND ")
	}

	query := fmt.Sprintf(`
		SELECT p.id, p.category_id, COALESCE(c.name, ''), p.name, p.slug, p.description,
		       p.price_idr, p.stock, p.unit, p.image_url, p.is_featured, p.is_active,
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
			GROUP BY product_id
		) rev ON rev.product_id = p.id
		LEFT JOIN (
			SELECT oi.product_id,
			       SUM(oi.quantity)::int AS sold_count
			FROM order_items oi
			JOIN orders o ON o.id = oi.order_id
			WHERE o.status = 'selesai'
			GROUP BY oi.product_id
		) sales ON sales.product_id = p.id
		%s
		ORDER BY p.is_featured DESC, p.created_at DESC
	`, whereClause)

	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.Product
	for rows.Next() {
		var p models.Product
		if err := rows.Scan(
			&p.ID, &p.CategoryID, &p.CategoryName, &p.Name, &p.Slug, &p.Description,
			&p.PriceIDR, &p.Stock, &p.Unit, &p.ImageURL, &p.IsFeatured, &p.IsActive,
			&p.AvgRating, &p.ReviewCount, &p.SoldCount,
			&p.CreatedAt, &p.UpdatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, p)
	}
	return list, rows.Err()
}

func (s *PostgresStore) GetProductByID(ctx context.Context, id uuid.UUID, includeInactive bool) (models.Product, error) {
	query := `
		SELECT p.id, p.category_id, COALESCE(c.name, ''), p.name, p.slug, p.description,
		       p.price_idr, p.stock, p.unit, p.image_url, p.is_featured, p.is_active,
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
			GROUP BY product_id
		) rev ON rev.product_id = p.id
		LEFT JOIN (
			SELECT oi.product_id,
			       SUM(oi.quantity)::int AS sold_count
			FROM order_items oi
			JOIN orders o ON o.id = oi.order_id
			WHERE o.status = 'selesai'
			GROUP BY oi.product_id
		) sales ON sales.product_id = p.id
		WHERE p.id = $1
	`
	if !includeInactive {
		query += ` AND p.is_active = TRUE`
	}
	var p models.Product
	err := s.pool.QueryRow(ctx, query, id).Scan(
		&p.ID, &p.CategoryID, &p.CategoryName, &p.Name, &p.Slug, &p.Description,
		&p.PriceIDR, &p.Stock, &p.Unit, &p.ImageURL, &p.IsFeatured, &p.IsActive,
		&p.AvgRating, &p.ReviewCount, &p.SoldCount,
		&p.CreatedAt, &p.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	return p, err
}

func (s *PostgresStore) CreateProduct(ctx context.Context, p models.Product) (models.Product, error) {
	err := s.pool.QueryRow(ctx, `
		INSERT INTO products (category_id, name, slug, description, price_idr, stock, unit, image_url, is_featured, is_active)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id, category_id, name, slug, description, price_idr, stock, unit, image_url, is_featured, is_active, created_at, updated_at
	`, p.CategoryID, p.Name, p.Slug, p.Description, p.PriceIDR, p.Stock, p.Unit, p.ImageURL, p.IsFeatured, p.IsActive).
		Scan(&p.ID, &p.CategoryID, &p.Name, &p.Slug, &p.Description, &p.PriceIDR, &p.Stock, &p.Unit, &p.ImageURL, &p.IsFeatured, &p.IsActive, &p.CreatedAt, &p.UpdatedAt)
	return p, err
}

func (s *PostgresStore) UpdateProduct(ctx context.Context, p models.Product) (models.Product, error) {
	err := s.pool.QueryRow(ctx, `
		UPDATE products SET
			category_id = $2, name = $3, slug = $4, description = $5,
			price_idr = $6, stock = $7, unit = $8, image_url = $9,
			is_featured = $10, is_active = $11
		WHERE id = $1
		RETURNING id, category_id, name, slug, description, price_idr, stock, unit, image_url, is_featured, is_active, created_at, updated_at
	`, p.ID, p.CategoryID, p.Name, p.Slug, p.Description, p.PriceIDR, p.Stock, p.Unit, p.ImageURL, p.IsFeatured, p.IsActive).
		Scan(&p.ID, &p.CategoryID, &p.Name, &p.Slug, &p.Description, &p.PriceIDR, &p.Stock, &p.Unit, &p.ImageURL, &p.IsFeatured, &p.IsActive, &p.CreatedAt, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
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

	if a.IsPrimary {
		if _, err := tx.Exec(ctx, `UPDATE addresses SET is_primary = FALSE WHERE user_id = $1`, a.UserID); err != nil {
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

	if a.IsPrimary {
		if _, err := tx.Exec(ctx, `UPDATE addresses SET is_primary = FALSE WHERE user_id = $1`, a.UserID); err != nil {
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
	return a, tx.Commit(ctx)
}

func (s *PostgresStore) DeleteAddress(ctx context.Context, userID, addressID uuid.UUID) error {
	ct, err := s.pool.Exec(ctx, `DELETE FROM addresses WHERE id = $1 AND user_id = $2`, addressID, userID)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PostgresStore) GetProductsForQuote(ctx context.Context, items []models.CheckoutItemInput) (int64, error) {
	var subtotal int64
	for _, it := range items {
		if it.Quantity <= 0 {
			return 0, fmt.Errorf("jumlah produk harus minimal 1")
		}
		var price int64
		var stock int
		var active bool
		err := s.pool.QueryRow(ctx, `SELECT price_idr, stock, is_active FROM products WHERE id = $1`, it.ProductID).
			Scan(&price, &stock, &active)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, ErrNotFound
		}
		if err != nil {
			return 0, err
		}
		if !active {
			return 0, fmt.Errorf("produk tidak lagi aktif")
		}
		if stock < it.Quantity {
			return 0, fmt.Errorf("%w: stok tersisa %d", ErrInsufficientStock, stock)
		}
		subtotal += price * int64(it.Quantity)
	}
	return subtotal, nil
}

// CreateOrderTx mengunci baris produk dengan FOR UPDATE untuk menjamin dua checkout bersamaan tidak membuat stok negatif.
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
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return order, err
	}
	defer tx.Rollback(ctx)

	var subtotalIDR int64
	var snapshots []models.OrderItem

	// Gabungkan duplikat product_id jika ada
	qtyByProduct := make(map[uuid.UUID]int)
	var orderedIDs []uuid.UUID
	for _, it := range req.Items {
		if it.Quantity <= 0 {
			return order, fmt.Errorf("jumlah pembelian tidak valid")
		}
		if _, exists := qtyByProduct[it.ProductID]; !exists {
			orderedIDs = append(orderedIDs, it.ProductID)
		}
		qtyByProduct[it.ProductID] += it.Quantity
	}

	for _, pid := range orderedIDs {
		qty := qtyByProduct[pid]
		var name, unit string
		var price int64
		var stock int
		var active bool
		err := tx.QueryRow(ctx, `
			SELECT name, unit, price_idr, stock, is_active
			FROM products WHERE id = $1 FOR UPDATE
		`, pid).Scan(&name, &unit, &price, &stock, &active)
		if errors.Is(err, pgx.ErrNoRows) {
			return order, ErrNotFound
		}
		if err != nil {
			return order, err
		}
		if !active {
			return order, fmt.Errorf("produk %s sedang tidak tersedia", name)
		}
		if stock < qty {
			return order, fmt.Errorf("%w: stok %s tersisa %d", ErrInsufficientStock, name, stock)
		}

		if _, err := tx.Exec(ctx, `UPDATE products SET stock = stock - $2 WHERE id = $1`, pid, qty); err != nil {
			return order, err
		}

		lineSub := price * int64(qty)
		subtotalIDR += lineSub
		snapshots = append(snapshots, models.OrderItem{
			ProductID:           pid,
			ProductNameSnapshot: name,
			UnitSnapshot:        unit,
			PriceIDRSnapshot:    price,
			Quantity:            qty,
			SubtotalIDR:         lineSub,
		})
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
			INSERT INTO order_items (order_id, product_id, product_name_snapshot, unit_snapshot, price_idr_snapshot, quantity, subtotal_idr)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			RETURNING id
		`, order.ID, snapshots[i].ProductID, snapshots[i].ProductNameSnapshot, snapshots[i].UnitSnapshot,
			snapshots[i].PriceIDRSnapshot, snapshots[i].Quantity, snapshots[i].SubtotalIDR).Scan(&snapshots[i].ID)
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
	return order, nil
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
	defer rows.Close()
	return scanOrders(rows)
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
	defer rows.Close()
	return scanOrders(rows)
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
			(SELECT COUNT(*) FROM products WHERE is_active = TRUE AND stock <= 5)
	`).Scan(&sum.PendingOrdersCount, &sum.ActiveOrdersCount, &sum.CompletedSalesIDR, &sum.LowStockCount)
	return sum, err
}

func (s *PostgresStore) hydrateOrderDetails(ctx context.Context, o models.Order) (models.Order, error) {
	itemRows, err := s.pool.Query(ctx, `
		SELECT oi.id, oi.order_id, oi.product_id, oi.product_name_snapshot,
		       COALESCE(p.image_url, ''), oi.unit_snapshot, oi.price_idr_snapshot, oi.quantity, oi.subtotal_idr
		FROM order_items oi
		LEFT JOIN products p ON p.id = oi.product_id
		WHERE oi.order_id = $1 ORDER BY oi.id ASC
	`, o.ID)
	if err != nil {
		return o, err
	}
	defer itemRows.Close()
	for itemRows.Next() {
		var it models.OrderItem
		if err := itemRows.Scan(&it.ID, &it.OrderID, &it.ProductID, &it.ProductNameSnapshot, &it.ProductImageSnapshot, &it.UnitSnapshot, &it.PriceIDRSnapshot, &it.Quantity, &it.SubtotalIDR); err != nil {
			return o, err
		}
		o.Items = append(o.Items, it)
	}

	histRows, err := s.pool.Query(ctx, `
		SELECT id, order_id, old_status, new_status, actor_email, actor_role, note, created_at
		FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC
	`, o.ID)
	if err != nil {
		return o, err
	}
	defer histRows.Close()
	for histRows.Next() {
		var h models.OrderStatusHistory
		if err := histRows.Scan(&h.ID, &h.OrderID, &h.OldStatus, &h.NewStatus, &h.ActorEmail, &h.ActorRole, &h.Note, &h.CreatedAt); err != nil {
			return o, err
		}
		o.History = append(o.History, h)
	}
	return o, nil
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
	rows, err := tx.Query(ctx, `SELECT product_id, quantity FROM order_items WHERE order_id = $1`, orderID)
	if err != nil {
		return err
	}
	type restoreItem struct {
		pid uuid.UUID
		qty int
	}
	var items []restoreItem
	for rows.Next() {
		var r restoreItem
		if err := rows.Scan(&r.pid, &r.qty); err != nil {
			rows.Close()
			return err
		}
		items = append(items, r)
	}
	rows.Close()

	for _, it := range items {
		if _, err := tx.Exec(ctx, `UPDATE products SET stock = stock + $2 WHERE id = $1`, it.pid, it.qty); err != nil {
			return err
		}
	}
	return nil
}

func generateOrderNumber() string {
	b := make([]byte, 3)
	_, _ = rand.Read(b)
	return fmt.Sprintf("PL-%s-%s", time.Now().Format("060102"), strings.ToUpper(hex.EncodeToString(b)))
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
		       r.rating, r.comment, r.created_at, r.updated_at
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
		if err := rows.Scan(&rev.ID, &rev.ProductID, &rev.OrderID, &rev.ReviewerName, &rev.Rating, &rev.Comment, &rev.CreatedAt, &rev.UpdatedAt); err != nil {
			return resp, err
		}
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
	err = s.pool.QueryRow(ctx, `
		SELECT r.id, r.product_id, r.order_id,
		       COALESCE(NULLIF(TRIM(pr.full_name), ''), 'Pelanggan Lokal'),
		       r.rating, r.comment, r.created_at, r.updated_at
		FROM product_reviews r
		JOIN profiles pr ON pr.id = r.user_id
		WHERE r.product_id = $1 AND r.user_id = $2
		ORDER BY r.created_at DESC
		LIMIT 1
	`, productID, userID).Scan(&rev.ID, &rev.ProductID, &rev.OrderID, &rev.ReviewerName, &rev.Rating, &rev.Comment, &rev.CreatedAt, &rev.UpdatedAt)
	if err == nil {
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

func (s *PostgresStore) UpsertProductReview(ctx context.Context, productID, userID uuid.UUID, rating int, comment string) (models.ProductReview, bool, error) {
	var rev models.ProductReview

	var prodExists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1 AND is_active = TRUE)`, productID).Scan(&prodExists); err != nil {
		return rev, false, err
	}
	if !prodExists {
		return rev, false, ErrNotFound
	}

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

	var unreviewedOrderID uuid.UUID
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
	`, userID, productID).Scan(&unreviewedOrderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return rev, false, ErrReviewAlreadySubmitted
	}
	if err != nil {
		return rev, false, err
	}

	err = s.pool.QueryRow(ctx, `
		INSERT INTO product_reviews (product_id, user_id, order_id, rating, comment)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, product_id, order_id, rating, comment, created_at, updated_at
	`, productID, userID, unreviewedOrderID, rating, strings.TrimSpace(comment)).
		Scan(&rev.ID, &rev.ProductID, &rev.OrderID, &rev.Rating, &rev.Comment, &rev.CreatedAt, &rev.UpdatedAt)
	if err != nil {
		return rev, false, err
	}

	_ = s.pool.QueryRow(ctx, `
		SELECT COALESCE(NULLIF(TRIM(full_name), ''), 'Pelanggan Lokal')
		FROM profiles WHERE id = $1
	`, userID).Scan(&rev.ReviewerName)
	rev.VerifiedPurchase = true
	return rev, true, nil
}
