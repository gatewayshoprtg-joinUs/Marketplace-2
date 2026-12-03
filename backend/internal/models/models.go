package models

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	OrderStatusMenungguKonfirmasi = "menunggu_konfirmasi"
	OrderStatusDikonfirmasi       = "dikonfirmasi"
	OrderStatusDisiapkan          = "disiapkan"
	OrderStatusDalamPengantaran   = "dalam_pengantaran"
	OrderStatusSelesai            = "selesai"
	OrderStatusDibatalkan         = "dibatalkan"
)

const (
	ShippingStatusCalculated          = "calculated"
	ShippingStatusPendingConfirmation = "pending_confirmation"
	ShippingStatusConfirmedByAdmin    = "confirmed_by_admin"
)

var ValidOrderStatuses = map[string]bool{
	OrderStatusMenungguKonfirmasi: true,
	OrderStatusDikonfirmasi:       true,
	OrderStatusDisiapkan:          true,
	OrderStatusDalamPengantaran:   true,
	OrderStatusSelesai:            true,
	OrderStatusDibatalkan:         true,
}

// BuyerCanCancelStatus: pembeli hanya boleh membatalkan sebelum status 'disiapkan'.
var BuyerCanCancelStatus = map[string]bool{
	OrderStatusMenungguKonfirmasi: true,
	OrderStatusDikonfirmasi:       true,
}

type Profile struct {
	ID        uuid.UUID `json:"id"`
	Email     string    `json:"email"`
	FullName  string    `json:"full_name"`
	Phone     string    `json:"phone"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Category struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	IconName  string    `json:"icon_name"`
	VenueSlug string    `json:"venue_slug,omitempty"`
	SortOrder int       `json:"sort_order"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type ProductVariant struct {
	ID                 string `json:"id"`
	Name               string `json:"name"`
	PrimaryValue       string `json:"primary_value,omitempty"`
	SecondaryValue     string `json:"secondary_value,omitempty"`
	ImageURL           string `json:"image_url,omitempty"`
	RecommendationNote string `json:"recommendation_note,omitempty"`
	PriceIDR           int64  `json:"price_idr"`
	CostPriceIDR       int64  `json:"cost_price_idr,omitempty"`
	Stock              int    `json:"stock"`
	SKU                string `json:"sku,omitempty"`
	IsActive           *bool  `json:"is_active,omitempty"`
}

func (v ProductVariant) Active() bool {
	return v.IsActive == nil || *v.IsActive
}

type Product struct {
	ID                    uuid.UUID        `json:"id"`
	CategoryID            *uuid.UUID       `json:"category_id"`
	CategoryName          string           `json:"category_name,omitempty"`
	VenueSlug             string           `json:"venue_slug,omitempty"`
	Name                  string           `json:"name"`
	Slug                  string           `json:"slug"`
	Description           string           `json:"description"`
	PriceIDR              int64            `json:"price_idr"`
	CostPriceIDR          int64            `json:"cost_price_idr,omitempty"`
	Stock                 int              `json:"stock"`
	Unit                  string           `json:"unit"`
	ImageURL              string           `json:"image_url"`
	EstimatedDeliveryText string           `json:"estimated_delivery_text,omitempty"`
	VariantGroupName      string           `json:"variant_group_name,omitempty"`
	Variants              []ProductVariant `json:"variants,omitempty"`
	IsFeatured            bool             `json:"is_featured"`
	IsActive              bool             `json:"is_active"`
	AvgRating             float64          `json:"avg_rating"`
	ReviewCount           int              `json:"review_count"`
	SoldCount             int              `json:"sold_count"`
	CreatedAt             time.Time        `json:"created_at"`
	UpdatedAt             time.Time        `json:"updated_at"`
}

type Address struct {
	ID            uuid.UUID `json:"id"`
	UserID        uuid.UUID `json:"user_id"`
	Label         string    `json:"label"`
	RecipientName string    `json:"recipient_name"`
	Phone         string    `json:"phone"`
	Province      string    `json:"province"`
	Regency       string    `json:"regency"`
	District      string    `json:"district"`
	Village       string    `json:"village"`
	StreetAddress string    `json:"street_address"`
	HouseNumber   string    `json:"house_number"`
	Landmark      string    `json:"landmark"`
	Latitude      float64   `json:"latitude"`
	Longitude     float64   `json:"longitude"`
	IsPrimary     bool      `json:"is_primary"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type StoreSettings struct {
	StoreName              string    `json:"store_name"`
	LogoText               string    `json:"logo_text"`
	LogoURL                string    `json:"logo_url,omitempty"`
	PrimaryColor           string    `json:"primary_color"`
	WhatsAppNumber         string    `json:"whatsapp_number"`
	StoreAddress           string    `json:"store_address"`
	RegencyName            string    `json:"regency_name"`
	Latitude               *float64  `json:"latitude"`
	Longitude              *float64  `json:"longitude"`
	ServiceRadiusKm        float64   `json:"service_radius_km"`
	BaseShippingFeeIDR     int64     `json:"base_shipping_fee_idr"`
	PerKmFeeIDR            int64     `json:"per_km_fee_idr"`
	RoundUpKm              bool      `json:"round_up_km"`
	ProvisionalShippingIDR int64     `json:"provisional_shipping_fee_idr"`
	OperatingDays             []string  `json:"operating_days,omitempty"`
	OperatingOpenTime         string    `json:"operating_open_time,omitempty"`
	OperatingCloseTime        string    `json:"operating_close_time,omitempty"`
	ProductGridColumnsMobile  int       `json:"product_grid_columns_mobile,omitempty"`
	ProductGridColumnsDesktop int       `json:"product_grid_columns_desktop,omitempty"`
	UpdatedAt                 time.Time `json:"updated_at"`
}

// PublicStoreConfig aman dikirim ke pengunjung tanpa membocorkan konfigurasi internal sensitif.
type PublicStoreConfig struct {
	StoreName                 string   `json:"store_name"`
	LogoText                  string   `json:"logo_text"`
	LogoURL                   string   `json:"logo_url,omitempty"`
	PrimaryColor              string   `json:"primary_color"`
	WhatsAppNumber            string   `json:"whatsapp_number"`
	StoreAddress              string   `json:"store_address"`
	RegencyName               string   `json:"regency_name"`
	StoreCoordinatesSet       bool     `json:"store_coordinates_set"`
	Latitude                  *float64 `json:"latitude,omitempty"`
	Longitude                 *float64 `json:"longitude,omitempty"`
	ServiceRadiusKm           float64  `json:"service_radius_km"`
	BaseShippingFeeIDR        int64    `json:"base_shipping_fee_idr"`
	PerKmFeeIDR               int64    `json:"per_km_fee_idr"`
	RoundUpKm                 bool     `json:"round_up_km"`
	ProvisionalShippingIDR    int64    `json:"provisional_shipping_fee_idr"`
	RoutingConfigured         bool     `json:"routing_configured"`
	OperatingDays             []string `json:"operating_days,omitempty"`
	OperatingOpenTime         string   `json:"operating_open_time,omitempty"`
	OperatingCloseTime        string   `json:"operating_close_time,omitempty"`
	ProductGridColumnsMobile  int      `json:"product_grid_columns_mobile,omitempty"`
	ProductGridColumnsDesktop int      `json:"product_grid_columns_desktop,omitempty"`
}

type CheckoutItemInput struct {
	ProductID uuid.UUID `json:"product_id"`
	VariantID string    `json:"variant_id,omitempty"`
	Quantity  int       `json:"quantity"`
}

type CheckoutQuoteRequest struct {
	Items     []CheckoutItemInput `json:"items"`
	Latitude  float64             `json:"latitude"`
	Longitude float64             `json:"longitude"`
}

type CheckoutQuoteResponse struct {
	SubtotalIDR        int64    `json:"subtotal_idr"`
	RouteDistanceKm    *float64 `json:"route_distance_km"`
	BilledDistanceKm   *float64 `json:"billed_distance_km"`
	ShippingFeeIDR     int64    `json:"shipping_fee_idr"`
	TotalCODIDR        int64    `json:"total_cod_idr"`
	ShippingStatus     string   `json:"shipping_status"`
	FormulaExplanation string   `json:"formula_explanation"`
	Message            string   `json:"message"`
	OutOfRadius        bool     `json:"out_of_radius"`
	ServiceRadiusKm    float64  `json:"service_radius_km"`
}

type CreateOrderRequest struct {
	Items         []CheckoutItemInput `json:"items"`
	RecipientName string              `json:"recipient_name"`
	Phone         string              `json:"phone"`
	Province      string              `json:"province"`
	Regency       string              `json:"regency"`
	District      string              `json:"district"`
	Village       string              `json:"village"`
	StreetAddress string              `json:"street_address"`
	HouseNumber   string              `json:"house_number"`
	Landmark      string              `json:"landmark"`
	Latitude      float64             `json:"latitude"`
	Longitude     float64             `json:"longitude"`
	CourierNote   string              `json:"courier_note"`
	CODConfirmed  bool                `json:"cod_confirmed"`
}

type OrderItem struct {
	ID                   uuid.UUID `json:"id"`
	OrderID              uuid.UUID `json:"order_id"`
	ProductID            uuid.UUID `json:"product_id"`
	VariantID            string    `json:"variant_id,omitempty"`
	VariantNameSnapshot  string    `json:"variant_name_snapshot,omitempty"`
	ProductNameSnapshot  string    `json:"product_name_snapshot"`
	ProductImageSnapshot string    `json:"product_image_snapshot,omitempty"`
	UnitSnapshot         string    `json:"unit_snapshot"`
	PriceIDRSnapshot     int64     `json:"price_idr_snapshot"`
	CostPriceIDRSnapshot int64     `json:"cost_price_idr_snapshot,omitempty"`
	Quantity             int       `json:"quantity"`
	SubtotalIDR          int64     `json:"subtotal_idr"`
}

type OrderStatusHistory struct {
	ID         uuid.UUID `json:"id"`
	OrderID    uuid.UUID `json:"order_id"`
	OldStatus  string    `json:"old_status"`
	NewStatus  string    `json:"new_status"`
	ActorEmail string    `json:"actor_email"`
	ActorRole  string    `json:"actor_role"`
	Note       string    `json:"note"`
	CreatedAt  time.Time `json:"created_at"`
}

type Order struct {
	ID              uuid.UUID            `json:"id"`
	OrderNumber     string               `json:"order_number"`
	UserID          uuid.UUID            `json:"user_id"`
	Status          string               `json:"status"`
	RecipientName   string               `json:"recipient_name"`
	RecipientPhone  string               `json:"recipient_phone"`
	Province        string               `json:"province"`
	Regency         string               `json:"regency"`
	District        string               `json:"district"`
	Village         string               `json:"village"`
	StreetAddress   string               `json:"street_address"`
	HouseNumber     string               `json:"house_number"`
	Landmark        string               `json:"landmark"`
	Latitude        float64              `json:"latitude"`
	Longitude       float64              `json:"longitude"`
	CourierNote     string               `json:"courier_note"`
	RouteDistanceKm *float64             `json:"route_distance_km"`
	ShippingStatus  string               `json:"shipping_status"`
	ShippingNote    string               `json:"shipping_note"`
	SubtotalIDR     int64                `json:"subtotal_idr"`
	ShippingFeeIDR  int64                `json:"shipping_fee_idr"`
	TotalCODIDR     int64                `json:"total_cod_idr"`
	CODConfirmed    bool                 `json:"cod_confirmed"`
	CancelReason    string               `json:"cancel_reason"`
	CreatedAt       time.Time            `json:"created_at"`
	UpdatedAt       time.Time            `json:"updated_at"`
	Items           []OrderItem          `json:"items,omitempty"`
	History         []OrderStatusHistory `json:"history,omitempty"`
}

type AdminDashboardSummary struct {
	PendingOrdersCount int   `json:"pending_orders_count"`
	ActiveOrdersCount  int   `json:"active_orders_count"`
	CompletedSalesIDR  int64 `json:"completed_sales_idr"`
	CompletedProfitIDR int64 `json:"completed_profit_idr"`
	LowStockCount      int   `json:"low_stock_count"`
}

type ProductReview struct {
	ID               uuid.UUID `json:"id"`
	ProductID        uuid.UUID `json:"product_id"`
	OrderID          uuid.UUID `json:"order_id,omitempty"`
	ReviewerName     string    `json:"reviewer_name"`
	Rating           int       `json:"rating"`
	Comment          string    `json:"comment"`
	Photos           []string  `json:"photos,omitempty"`
	VerifiedPurchase bool      `json:"verified_purchase"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

type ProductReviewSummary struct {
	AverageRating float64        `json:"average_rating"`
	TotalReviews  int            `json:"total_reviews"`
	RatingCounts  map[string]int `json:"rating_counts"`
}

type ProductReviewListResponse struct {
	Summary ProductReviewSummary `json:"summary"`
	Items   []ProductReview      `json:"items"`
}

type ReviewEligibilityResponse struct {
	CanReview         bool           `json:"can_review"`
	HasCompletedOrder bool           `json:"has_completed_order"`
	AlreadyReviewed   bool           `json:"already_reviewed,omitempty"`
	ExistingReview    *ProductReview `json:"existing_review,omitempty"`
	Reason            string         `json:"reason,omitempty"`
}

type CreateProductReviewRequest struct {
	Rating  int        `json:"rating"`
	Comment string     `json:"comment"`
	Photos  []string   `json:"photos,omitempty"`
	OrderID *uuid.UUID `json:"order_id,omitempty"`
}

var (
	phoneRegex   = regexp.MustCompile(`^[0-9+][0-9\-\s]{7,18}$`)
	hexRegex     = regexp.MustCompile(`^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$`)
	hhmmRegex    = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
	DefaultOperatingDays = []string{"Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"}
)

func ValidateCoordinates(lat, lng float64) error {
	if math.IsNaN(lat) || math.IsInf(lat, 0) || math.IsNaN(lng) || math.IsInf(lng, 0) {
		return fmt.Errorf("koordinat tidak valid")
	}
	if lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		return fmt.Errorf("koordinat berada di luar jangkauan bumi (-90..90, -180..180)")
	}
	if lat == 0 && lng == 0 {
		return fmt.Errorf("silakan pilih pin lokasi pengiriman pada peta terlebih dahulu")
	}
	return nil
}

func ValidateAddressFields(recipient, phone, province, regency, district, village, street, landmark string) error {
	if err := requireLen(recipient, "nama penerima", 2, 100); err != nil {
		return err
	}
	phoneTrim := strings.TrimSpace(phone)
	if !phoneRegex.MatchString(phoneTrim) {
		return fmt.Errorf("nomor telepon/WhatsApp tidak valid (gunakan 8–19 digit angka)")
	}
	if err := requireLen(province, "provinsi", 2, 80); err != nil {
		return err
	}
	if err := requireLen(regency, "kabupaten/kota", 2, 80); err != nil {
		return err
	}
	if err := requireLen(district, "kecamatan", 2, 80); err != nil {
		return err
	}
	if err := requireLen(village, "desa/kelurahan", 2, 80); err != nil {
		return err
	}
	if err := requireLen(street, "nama jalan", 3, 250); err != nil {
		return err
	}
	if err := requireLen(landmark, "patokan alamat", 3, 200); err != nil {
		return err
	}
	return nil
}

func ValidateReviewInput(rating int, comment string) error {
	if rating < 1 || rating > 5 {
		return fmt.Errorf("rating bintang harus antara 1 sampai 5")
	}
	trimmed := strings.TrimSpace(comment)
	runeLen := len([]rune(trimmed))
	if runeLen < 5 {
		return fmt.Errorf("ulasan singkat wajib diisi minimal 5 karakter")
	}
	if runeLen > 500 {
		return fmt.Errorf("ulasan singkat maksimal 500 karakter")
	}
	return nil
}

func ValidateReviewPhotos(photos []string) error {
	if len(photos) > 3 {
		return fmt.Errorf("maksimal 3 foto per ulasan")
	}
	for _, p := range photos {
		trimmed := strings.TrimSpace(p)
		if trimmed == "" {
			return fmt.Errorf("lampiran foto ulasan tidak valid")
		}
		if len(trimmed) > 350*1024 {
			return fmt.Errorf("ukuran foto ulasan terlalu besar (maksimal ~250KB per foto)")
		}
		if !strings.HasPrefix(trimmed, "data:image/") && !strings.HasPrefix(trimmed, "https://") && !strings.HasPrefix(trimmed, "http://") {
			return fmt.Errorf("format foto ulasan harus berupa gambar atau URL valid")
		}
	}
	return nil
}

func ValidatePrimaryColorHex(raw string, fallback string) string {
	trimmed := strings.TrimSpace(raw)
	if hexRegex.MatchString(trimmed) {
		return strings.ToUpper(trimmed)
	}
	return fallback
}

func ValidateOperatingTime(hhmm string) bool {
	return hhmmRegex.MatchString(strings.TrimSpace(hhmm))
}

func requireLen(val, field string, minLen, maxLen int) error {
	t := strings.TrimSpace(val)
	if len(t) < minLen {
		return fmt.Errorf("%s wajib diisi minimal %d karakter", field, minLen)
	}
	if len(t) > maxLen {
		return fmt.Errorf("%s maksimal %d karakter", field, maxLen)
	}
	return nil
}
