package api

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"pasarlokal/backend/internal/auth"
)

var (
	timeRe  = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
	colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	trackRe = regexp.MustCompile(`^[A-Za-z0-9 ./_\-]{0,64}$`)
	waRe    = regexp.MustCompile(`^[0-9+]{0,20}$`)

	statusRank = map[string]int{"baru": 0, "dikonfirmasi": 1, "diantar": 2, "selesai": 3, "dibatalkan": 4}
	allDays    = []string{"senin", "selasa", "rabu", "kamis", "jumat", "sabtu", "minggu"}
)

// Kolom admin = kolom pembeli + harga modal (hanya lewat endpoint /admin).
const adminProductCols = `p.id,p.seller_id,p.category_id,p.venue_slug,p.name,p.slug,p.description,p.price,p.cost_price_idr,p.stock,p.weight_gram,p.unit,p.image_paths,p.estimated_delivery_text,p.variant_group_name,p.variant_note,p.variants,p.is_featured,p.is_active,p.avg_rating,p.review_count,p.sold_count,p.created_at,p.updated_at`

var productReturning = strings.ReplaceAll(adminProductCols, "p.", "")

// ---------- dashboard ----------

// Seluruh angka dihitung di database atas SEMUA pesanan (frontend lama hanya menjumlah 30 pesanan terakhir).
func (s *Server) adminDashboard(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	wib := time.FixedZone("WIB", 7*3600)
	now := time.Now().In(wib)
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, wib).UTC().Format(time.RFC3339)
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		var pending, active, today, lowStock int
		var sales, profit, unread int64
		err := tx.QueryRow(ctx, `select
				count(*) filter (where status = 'baru')::int,
				count(*) filter (where status in ('dikonfirmasi','diantar'))::int,
				count(*) filter (where created_at >= $1::timestamptz)::int,
				coalesce(sum(total_cod_idr) filter (where status = 'selesai'), 0)::bigint
			from public.orders`, start).Scan(&pending, &active, &today, &sales)
		if err != nil {
			return nil, err
		}
		err = tx.QueryRow(ctx, `select coalesce(sum(i.subtotal_idr - coalesce(i.cost_price_idr_snapshot, 0) * i.qty), 0)::bigint
			from public.order_items i join public.orders o on o.id = i.order_id where o.status = 'selesai'`).Scan(&profit)
		if err != nil {
			return nil, err
		}
		if err = tx.QueryRow(ctx, `select coalesce(sum(unread_for_admin), 0)::bigint from public.chat_threads`).Scan(&unread); err != nil {
			return nil, err
		}
		if err = tx.QueryRow(ctx, `select count(*)::int from public.products where seller_id = auth.uid() and is_active and stock <= 5`).Scan(&lowStock); err != nil {
			return nil, err
		}
		return map[string]any{
			"pending_orders_count": pending, "active_orders_count": active, "today_orders_count": today,
			"unread_chats_count": unread, "completed_sales_idr": sales, "completed_profit_idr": profit,
			"low_stock_count": lowStock,
		}, nil
	})
}

// ---------- pesanan ----------

func (s *Server) adminListOrders(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	q := r.URL.Query()
	page, size := paging(q, 25)
	status := str(q.Get("status"), 20)
	if status == "all" {
		status = ""
	}
	if _, ok := statusRank[status]; status != "" && !ok {
		return bad("Status pesanan tidak valid.")
	}
	search := likeEscape(q.Get("q"))
	const where = `($1::text = '' or o.status = $1)
	  and ($2::text = '' or o.order_number ilike '%' || $2 || '%' escape '\'
	       or o.recipient_name ilike '%' || $2 || '%' escape '\'
	       or o.recipient_phone ilike '%' || $2 || '%' escape '\'
	       or o.tracking_number ilike '%' || $2 || '%' escape '\')`
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		total, err := count(ctx, tx, "public.orders o where "+where, status, search)
		if err != nil {
			return nil, err
		}
		items, err := many(ctx, tx,
			orderSelect(true, true)+"where "+where+" order by o.created_at desc limit $3 offset $4",
			"t.created_at desc", status, search, size, page*size)
		if err != nil {
			return nil, err
		}
		return pageResp{Items: items, Total: total, HasMore: (page+1)*size < total, Page: page, PageSize: size}, nil
	})
}

// adminUpdateOrderStatus: hanya maju (baru -> dikonfirmasi -> diantar -> selesai). Pembatalan WAJIB
// lewat RPC cancel_order agar stok dikembalikan (UPDATE status langsung tidak me-restock).
func (s *Server) adminUpdateOrderStatus(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Status         string  `json:"status"`
		TrackingNumber *string `json:"tracking_number"`
		Reason         string  `json:"reason"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	in.Status = str(in.Status, 20)
	if _, ok := statusRank[in.Status]; !ok {
		return bad("Status pesanan tidak valid.")
	}
	track := ""
	if in.TrackingNumber != nil {
		track = strings.TrimSpace(*in.TrackingNumber)
		if !trackRe.MatchString(track) {
			return bad("Nomor resi tidak valid.")
		}
	}
	reason := str(in.Reason, 300)
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		var cur string
		if err := tx.QueryRow(ctx, `select status from public.orders where id = $1::uuid for update`, id).Scan(&cur); err != nil {
			return nil, err
		}
		if cur == "selesai" || cur == "dibatalkan" {
			return nil, conflict("Pesanan yang sudah selesai atau dibatalkan tidak dapat diubah.")
		}
		if in.Status == "dibatalkan" {
			if _, err := tx.Exec(ctx, `select public.cancel_order($1::uuid, nullif($2::text, ''))`, id, reason); err != nil {
				return nil, err
			}
		} else {
			if statusRank[in.Status] < statusRank[cur] {
				return nil, conflict("Status pesanan tidak boleh mundur.")
			}
			if _, err := tx.Exec(ctx, `update public.orders set status = $2,
				tracking_number = case when $3::boolean then nullif($4::text, '') else tracking_number end
				where id = $1::uuid`, id, in.Status, in.TrackingNumber != nil, track); err != nil {
				return nil, err
			}
		}
		return one(ctx, tx, orderSelect(true, true)+`where o.id = $1::uuid`, id)
	})
}

// ---------- produk ----------

type variantIn struct {
	ID                 string  `json:"id"`
	Name               string  `json:"name"`
	PrimaryValue       string  `json:"primary_value"`
	SecondaryValue     string  `json:"secondary_value"`
	ImageURL           string  `json:"image_url"`
	RecommendationNote string  `json:"recommendation_note"`
	PriceIDR           float64 `json:"price_idr"`
	CostPriceIDR       float64 `json:"cost_price_idr"`
	Stock              float64 `json:"stock"`
	SKU                string  `json:"sku"`
	IsActive           *bool   `json:"is_active"`
}

type productIn struct {
	CategoryID            *string     `json:"category_id"`
	VenueSlug             string      `json:"venue_slug"`
	Name                  string      `json:"name"`
	Slug                  string      `json:"slug"`
	Description           string      `json:"description"`
	PriceIDR              float64     `json:"price_idr"`
	CostPriceIDR          float64     `json:"cost_price_idr"`
	Stock                 float64     `json:"stock"`
	WeightGram            float64     `json:"weight_gram"`
	Unit                  string      `json:"unit"`
	ImagePaths            []string    `json:"image_paths"`
	ImageURL              string      `json:"image_url"`
	EstimatedDeliveryText string      `json:"estimated_delivery_text"`
	IsFeatured            bool        `json:"is_featured"`
	IsActive              *bool       `json:"is_active"`
	VariantGroupName      string      `json:"variant_group_name"`
	VariantNote           string      `json:"variant_note"`
	Variants              []variantIn `json:"variants"`
}

type productRow struct {
	CategoryID                                                     *string
	Venue, Name, Slug, Description, Unit, Delivery, Group, Note    string
	Price, Cost, Stock, Weight                                     int64
	ImagesJSON, VariantsJSON                                       string
	Featured, Active                                               bool
}

func (p *productRow) args() []any {
	return []any{p.CategoryID, p.Venue, p.Name, p.Slug, p.Description, p.Price, p.Cost, p.Stock, p.Weight,
		p.Unit, p.ImagesJSON, p.Delivery, p.Featured, p.Active, p.Group, p.Note, p.VariantsJSON}
}

func normalizeVariants(in []variantIn) ([]map[string]any, error) {
	if len(in) > 50 {
		return nil, bad("Maksimal 50 varian per produk.")
	}
	out := make([]map[string]any, 0, len(in))
	for _, v := range in {
		name := str(v.Name, 100)
		if name == "" {
			return nil, bad("Nama varian wajib diisi.")
		}
		id := str(v.ID, 64)
		if id == "" {
			id = newUUID()
		}
		m := map[string]any{
			"id": id, "name": name,
			"price_idr":     clampInt(v.PriceIDR, 0, 1_000_000_000_000),
			"cost_price_idr": clampInt(v.CostPriceIDR, 0, 1_000_000_000_000),
			"stock":         clampInt(v.Stock, 0, 1_000_000),
			"is_active":     v.IsActive == nil || *v.IsActive,
		}
		if s := str(v.PrimaryValue, 100); s != "" {
			m["primary_value"] = s
		}
		if s := str(v.SecondaryValue, 100); s != "" {
			m["secondary_value"] = s
		}
		if s := str(v.ImageURL, 500); s != "" {
			m["image_url"] = s
		}
		if s := str(v.RecommendationNote, 300); s != "" {
			m["recommendation_note"] = s
		}
		if s := str(v.SKU, 64); s != "" {
			m["sku"] = s
		}
		out = append(out, m)
	}
	return out, nil
}

func normalizeProduct(in productIn, creating bool) (*productRow, error) {
	name := str(in.Name, 160)
	if name == "" {
		return nil, bad("Nama produk wajib diisi.")
	}
	var cat *string
	if in.CategoryID != nil {
		if id := strings.TrimSpace(*in.CategoryID); id != "" {
			if !isUUID(id) {
				return nil, bad("Kategori tidak valid.")
			}
			cat = &id
		}
	}
	venue := str(in.VenueSlug, 60)
	if venue == "" {
		venue = "pasar-inpres"
	}
	slug := str(in.Slug, 120)
	switch {
	case slug != "":
		slug = slugify(slug)
	case creating:
		slug = slugify(name) + "-" + strconv.FormatInt(time.Now().UnixMilli(), 36)
	}
	paths := in.ImagePaths
	if len(paths) == 0 && strings.TrimSpace(in.ImageURL) != "" {
		paths = []string{in.ImageURL}
	}
	imgs := make([]string, 0, 5) // batas CHECK di DB: maksimal 5 gambar
	for _, p := range paths {
		if p = str(p, 500); p != "" {
			imgs = append(imgs, p)
		}
		if len(imgs) == 5 {
			break
		}
	}
	variants, err := normalizeVariants(in.Variants)
	if err != nil {
		return nil, err
	}
	group, note := "", ""
	if len(variants) > 0 {
		if group = str(in.VariantGroupName, 60); group == "" {
			group = "Varian"
		}
		note = str(in.VariantNote, 300)
	}
	unit := str(in.Unit, 30)
	if unit == "" {
		unit = "pcs"
	}
	return &productRow{
		CategoryID: cat, Venue: venue, Name: name, Slug: slug, Description: str(in.Description, 5000), Unit: unit,
		Delivery: str(in.EstimatedDeliveryText, 120), Group: group, Note: note,
		Price: clampInt(in.PriceIDR, 0, 1_000_000_000_000), Cost: clampInt(in.CostPriceIDR, 0, 1_000_000_000_000),
		Stock: clampInt(in.Stock, 0, 10_000_000), Weight: clampInt(in.WeightGram, 0, 100_000_000),
		ImagesJSON: jsonText(imgs), VariantsJSON: jsonText(variants),
		Featured: in.IsFeatured, Active: in.IsActive == nil || *in.IsActive,
	}, nil
}

func (s *Server) adminListProducts(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	q := r.URL.Query()
	page, size := paging(q, 24)
	venue := str(q.Get("venue"), 60)
	if venue == "all" {
		venue = ""
	}
	catID := str(q.Get("category_id"), 64)
	if catID == "all" {
		catID = ""
	}
	if catID != "" && !isUUID(catID) {
		return bad("Kategori tidak valid.")
	}
	where := `($1::text = '' or p.venue_slug = $1) and ($2::text = '' or p.category_id::text = $2)
		and ($3::text = '' or p.name ilike '%' || $3 || '%' escape '\')`
	switch q.Get("stock_filter") {
	case "low":
		where += ` and p.is_active and p.stock > 0 and p.stock <= 5`
	case "out":
		where += ` and p.stock <= 0`
	case "inactive":
		where += ` and not p.is_active`
	}
	search := likeEscape(q.Get("q"))
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		total, err := count(ctx, tx, "public.products p where "+where, venue, catID, search)
		if err != nil {
			return nil, err
		}
		items, err := many(ctx, tx,
			"select "+adminProductCols+" from public.products p where "+where+" order by p.created_at desc, p.id limit $4 offset $5",
			"t.created_at desc, t.id", venue, catID, search, size, page*size)
		if err != nil {
			return nil, err
		}
		return pageResp{Items: items, Total: total, HasMore: (page+1)*size < total, Page: page, PageSize: size}, nil
	})
}

func (s *Server) adminCreateProduct(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in productIn
	if err := decode(r, &in); err != nil {
		return err
	}
	p, err := normalizeProduct(in, true)
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `insert into public.products
			(seller_id, category_id, venue_slug, name, slug, description, price, cost_price_idr, stock, weight_gram, unit,
			 image_paths, estimated_delivery_text, is_featured, is_active, variant_group_name, variant_note, variants)
			values (auth.uid(), $1::uuid, $2, $3, $4, $5, $6::numeric, $7::bigint, $8::int, $9::int, $10,
			 array(select jsonb_array_elements_text($11::jsonb)), nullif($12::text, ''), $13, $14,
			 nullif($15::text, ''), nullif($16::text, ''), $17::jsonb)
			returning `+productReturning, p.args()...)
	})
}

func (s *Server) adminUpdateProduct(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in productIn
	if err := decode(r, &in); err != nil {
		return err
	}
	p, err := normalizeProduct(in, false)
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `update public.products set category_id = $1::uuid, venue_slug = $2, name = $3,
			slug = coalesce(nullif($4::text, ''), slug), description = $5, price = $6::numeric, cost_price_idr = $7::bigint,
			stock = $8::int, weight_gram = $9::int, unit = $10,
			image_paths = array(select jsonb_array_elements_text($11::jsonb)),
			estimated_delivery_text = nullif($12::text, ''), is_featured = $13, is_active = $14,
			variant_group_name = nullif($15::text, ''), variant_note = nullif($16::text, ''), variants = $17::jsonb
			where id = $18::uuid returning `+productReturning, append(p.args(), id)...)
	})
}

func (s *Server) adminDeleteProduct(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusNoContent, func(ctx context.Context, tx pgx.Tx) (any, error) {
		tag, err := tx.Exec(ctx, `delete from public.products where id = $1::uuid`, id)
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23503" {
			return nil, conflict("Produk sudah tercatat di pesanan sehingga tidak dapat dihapus. Nonaktifkan produk ini sebagai gantinya.")
		}
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, pgx.ErrNoRows
		}
		return nil, nil
	})
}

// ---------- kategori & tujuan belanja ----------

type refIn struct {
	Name      string  `json:"name"`
	Slug      string  `json:"slug"`
	Subtitle  string  `json:"subtitle"`
	IconName  string  `json:"icon_name"`
	VenueSlug string  `json:"venue_slug"`
	SortOrder float64 `json:"sort_order"`
	IsActive  *bool   `json:"is_active"`
}

func (in refIn) normalized(defIcon string) (name, slug, icon string, sort int64, active bool, err error) {
	name = str(in.Name, 80)
	if name == "" {
		return "", "", "", 0, false, bad("Nama wajib diisi.")
	}
	slug = str(in.Slug, 80)
	if slug == "" {
		slug = name
	}
	slug = slugify(slug)
	icon = str(in.IconName, 40)
	if icon == "" {
		icon = defIcon
	}
	return name, slug, icon, clampInt(in.SortOrder, 1, 10000), in.IsActive == nil || *in.IsActive, nil
}

func (s *Server) adminListCategories(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return many(ctx, tx, `select `+categoryCols+` from public.categories`, "t.sort_order, t.name")
	})
}

func (s *Server) adminCreateCategory(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in refIn
	if err := decode(r, &in); err != nil {
		return err
	}
	name, slug, icon, sort, active, err := in.normalized("package")
	if err != nil {
		return err
	}
	venue := str(in.VenueSlug, 60)
	if venue == "" {
		venue = "pasar-inpres"
	}
	return s.runAdmin(w, r, c, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `insert into public.categories (name, slug, icon_name, venue_slug, sort_order, is_active)
			values ($1, $2, $3, $4, $5::int, $6) returning `+categoryCols, name, slug, icon, venue, sort, active)
	})
}

func (s *Server) adminUpdateCategory(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in refIn
	if err := decode(r, &in); err != nil {
		return err
	}
	name, slug, icon, sort, active, err := in.normalized("package")
	if err != nil {
		return err
	}
	venue := str(in.VenueSlug, 60)
	if venue == "" {
		venue = "pasar-inpres"
	}
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `update public.categories set name = $2, slug = $3, icon_name = $4, venue_slug = $5,
			sort_order = $6::int, is_active = $7 where id = $1::uuid returning `+categoryCols, id, name, slug, icon, venue, sort, active)
	})
}

func (s *Server) adminDeleteCategory(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusNoContent, func(ctx context.Context, tx pgx.Tx) (any, error) {
		tag, err := tx.Exec(ctx, `delete from public.categories where id = $1::uuid`, id)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, pgx.ErrNoRows
		}
		return nil, nil
	})
}

func (s *Server) adminListVenues(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return many(ctx, tx, `select `+venueCols+` from public.shopping_venues`, "t.sort_order, t.name")
	})
}

func (s *Server) adminCreateVenue(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in refIn
	if err := decode(r, &in); err != nil {
		return err
	}
	name, slug, icon, sort, active, err := in.normalized("store")
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `insert into public.shopping_venues (slug, name, subtitle, icon_name, sort_order, is_active)
			values ($1, $2, $3, $4, $5::int, $6) returning `+venueCols, slug, name, str(in.Subtitle, 160), icon, sort, active)
	})
}

func (s *Server) adminUpdateVenue(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in refIn
	if err := decode(r, &in); err != nil {
		return err
	}
	name, slug, icon, sort, active, err := in.normalized("store")
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `update public.shopping_venues set slug = $2, name = $3, subtitle = $4, icon_name = $5,
			sort_order = $6::int, is_active = $7 where id = $1::uuid returning `+venueCols,
			id, slug, name, str(in.Subtitle, 160), icon, sort, active)
	})
}

func (s *Server) adminDeleteVenue(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	return s.runAdmin(w, r, c, http.StatusNoContent, func(ctx context.Context, tx pgx.Tx) (any, error) {
		tag, err := tx.Exec(ctx, `delete from public.shopping_venues where id = $1::uuid`, id)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, pgx.ErrNoRows
		}
		return nil, nil
	})
}

// ---------- pengaturan toko ----------

func (s *Server) adminUpdateStore(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in struct {
		StoreName      string   `json:"store_name"`
		LogoText       string   `json:"logo_text"`
		LogoURL        string   `json:"logo_url"`
		PrimaryColor   string   `json:"primary_color"`
		Whatsapp       string   `json:"whatsapp_number"`
		StoreAddress   string   `json:"store_address"`
		RegencyName    string   `json:"regency_name"`
		Latitude       *float64 `json:"latitude"`
		Longitude      *float64 `json:"longitude"`
		RadiusKM       float64  `json:"service_radius_km"`
		BaseFee        float64  `json:"base_shipping_fee_idr"`
		PerKMFee       float64  `json:"per_km_fee_idr"`
		RoundUpKM      *bool    `json:"round_up_km"`
		ProvisionalFee float64  `json:"provisional_shipping_fee_idr"`
		Days           []string `json:"operating_days"`
		OpenTime       string   `json:"operating_open_time"`
		CloseTime      string   `json:"operating_close_time"`
		GridMobile     float64  `json:"product_grid_columns_mobile"`
		GridDesktop    float64  `json:"product_grid_columns_desktop"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	name := str(in.StoreName, 80)
	if name == "" {
		return bad("Nama toko wajib diisi.")
	}
	color := str(in.PrimaryColor, 7)
	if color == "" {
		color = "#356B65"
	}
	if !colorRe.MatchString(color) {
		return bad("Warna utama harus berformat #RRGGBB.")
	}
	wa := strings.ReplaceAll(strings.TrimSpace(in.Whatsapp), " ", "")
	if !waRe.MatchString(wa) {
		return bad("Nomor WhatsApp hanya boleh berisi angka dan tanda +.")
	}
	if (in.Latitude == nil) != (in.Longitude == nil) {
		return bad("Koordinat toko harus berisi latitude dan longitude.")
	}
	if in.Latitude != nil && (*in.Latitude < -90 || *in.Latitude > 90 || *in.Longitude < -180 || *in.Longitude > 180) {
		return bad("Koordinat toko di luar jangkauan.")
	}
	if in.RadiusKM < 0 || in.RadiusKM > 1000 {
		return bad("Radius layanan harus antara 0 dan 1000 km.")
	}
	open, closeT := str(in.OpenTime, 5), str(in.CloseTime, 5)
	if open == "" {
		open = "07:00"
	}
	if closeT == "" {
		closeT = "21:00"
	}
	if !timeRe.MatchString(open) || !timeRe.MatchString(closeT) {
		return bad("Jam operasional harus berformat HH:MM.")
	}
	valid := map[string]bool{}
	for _, d := range allDays {
		valid[d] = true
	}
	seen := map[string]bool{}
	days := make([]string, 0, 7)
	for _, d := range in.Days {
		d = strings.ToLower(strings.TrimSpace(d))
		if !valid[d] {
			return bad("Hari operasional tidak valid.")
		}
		if !seen[d] {
			seen[d] = true
			days = append(days, d)
		}
	}
	if len(days) == 0 {
		days = allDays
	}
	mobile := clampInt(in.GridMobile, 1, 3)
	if in.GridMobile == 0 {
		mobile = 2
	}
	desktop := clampInt(in.GridDesktop, 2, 5)
	if in.GridDesktop == 0 {
		desktop = 4
	}
	money := func(f float64) int64 { return clampInt(f, 0, 1_000_000_000) }

	return s.runAdmin(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `update public.store_settings set store_name = $1, logo_text = $2, logo_url = nullif($3::text, ''),
			primary_color = $4, whatsapp_number = $5, store_address = $6, regency_name = $7,
			operating_days = $8::jsonb, operating_open_time = $9, operating_close_time = $10,
			product_grid_columns_mobile = $11::int, product_grid_columns_desktop = $12::int,
			latitude = $13::float8, longitude = $14::float8, service_radius_km = $15::numeric,
			base_shipping_fee_idr = $16::bigint, per_km_fee_idr = $17::bigint, round_up_km = $18,
			provisional_shipping_fee_idr = $19::bigint
			where id = 1 returning `+storeCols,
			name, str(in.LogoText, 40), str(in.LogoURL, 500), color, wa, str(in.StoreAddress, 300), str(in.RegencyName, 100),
			jsonText(days), open, closeT, mobile, desktop, in.Latitude, in.Longitude, in.RadiusKM,
			money(in.BaseFee), money(in.PerKMFee), in.RoundUpKM == nil || *in.RoundUpKM, money(in.ProvisionalFee))
	})
}
