package api

import (
	"context"
	"net/http"

	"github.com/jackc/pgx/v5"

	"pasarlokal/backend/internal/auth"
)

const (
	storeCols    = `id,store_name,logo_text,logo_url,primary_color,whatsapp_number,store_address,regency_name,operating_days,operating_open_time,operating_close_time,product_grid_columns_mobile,product_grid_columns_desktop,latitude,longitude,service_radius_km,base_shipping_fee_idr,per_km_fee_idr,round_up_km,provisional_shipping_fee_idr,updated_at`
	venueCols    = `id,slug,name,subtitle,icon_name,sort_order,is_active`
	categoryCols = `id,name,slug,icon_name,venue_slug,sort_order,is_active`
	reviewCols   = `id,product_id,order_id,buyer_id,reviewer_name,rating,comment,image_paths,verified_purchase,created_at,updated_at`

	// Varian untuk publik: buang cost_price_idr (harga modal) dari setiap elemen JSON.
	variantsPublic = `case when jsonb_typeof(p.variants) = 'array' then (select coalesce(jsonb_agg(v - 'cost_price_idr'), '[]'::jsonb) from jsonb_array_elements(p.variants) v) else '[]'::jsonb end`

	// Kolom produk untuk pembeli. cost_price_idr TIDAK pernah ikut.
	productListCols = `p.id,p.seller_id,p.name,p.slug,p.price,p.stock,p.unit,p.image_paths,p.venue_slug,p.category_id,p.is_featured,p.avg_rating,p.review_count,p.sold_count,` +
		variantsPublic + ` as variants,p.variant_group_name,p.variant_note,p.estimated_delivery_text,p.weight_gram,p.created_at`
)

func (s *Server) getStore(w http.ResponseWriter, r *http.Request, _ *auth.Claims) error {
	w.Header().Set("Cache-Control", "public, max-age=30")
	return s.run(w, r, nil, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `select `+storeCols+` from public.store_settings where id = 1`)
	})
}

func (s *Server) listVenues(w http.ResponseWriter, r *http.Request, _ *auth.Claims) error {
	w.Header().Set("Cache-Control", "public, max-age=30")
	return s.run(w, r, nil, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return many(ctx, tx, `select `+venueCols+` from public.shopping_venues where is_active`, "t.sort_order, t.name")
	})
}

func (s *Server) listCategories(w http.ResponseWriter, r *http.Request, _ *auth.Claims) error {
	w.Header().Set("Cache-Control", "public, max-age=30")
	return s.run(w, r, nil, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return many(ctx, tx, `select `+categoryCols+` from public.categories where is_active`, "t.sort_order, t.name")
	})
}

func (s *Server) listProducts(w http.ResponseWriter, r *http.Request, _ *auth.Claims) error {
	q := r.URL.Query()
	page, size := paging(q, 24)
	venue := str(q.Get("venue"), 60)
	catID := str(q.Get("category_id"), 64)
	catSlug := str(q.Get("category_slug"), 80)
	if catID != "" && !isUUID(catID) {
		return bad("Kategori tidak valid.")
	}
	search := likeEscape(q.Get("q"))

	const where = `p.is_active
	  and ($1::text = '' or p.venue_slug = $1)
	  and ($2::text = '' or p.category_id::text = $2)
	  and ($3::text = '' or p.category_id in (select c.id from public.categories c where c.slug = $3))
	  and ($4::text = '' or p.name ilike '%' || $4 || '%' escape '\')`

	w.Header().Set("Cache-Control", "public, max-age=15")
	return s.run(w, r, nil, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		total, err := count(ctx, tx, "public.products p where "+where, venue, catID, catSlug, search)
		if err != nil {
			return nil, err
		}
		items, err := many(ctx, tx,
			"select "+productListCols+" from public.products p where "+where+" order by p.created_at desc, p.id limit $5 offset $6",
			"t.created_at desc, t.id", venue, catID, catSlug, search, size, page*size)
		if err != nil {
			return nil, err
		}
		return pageResp{Items: items, Total: total, HasMore: (page+1)*size < total, Page: page, PageSize: size}, nil
	})
}

func (s *Server) getProduct(w http.ResponseWriter, r *http.Request, _ *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "public, max-age=15")
	return s.run(w, r, nil, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `select `+productListCols+`,p.description,p.is_active,p.updated_at
			from public.products p where p.id = $1::uuid and p.is_active`, id)
	})
}

// listReviews menghitung ringkasan rating dari SELURUH ulasan produk (bukan hanya halaman ini).
func (s *Server) listReviews(w http.ResponseWriter, r *http.Request, _ *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	page, size := paging(r.URL.Query(), 20)
	return s.run(w, r, nil, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		items, err := many(ctx, tx,
			`select `+reviewCols+` from public.reviews where product_id = $1::uuid order by created_at desc limit $2 offset $3`,
			"t.created_at desc", id, size, page*size)
		if err != nil {
			return nil, err
		}
		var total, c1, c2, c3, c4, c5 int
		var avg float64
		err = tx.QueryRow(ctx, `select count(*)::int,
				coalesce(round(avg(rating)::numeric, 1), 0)::float8,
				count(*) filter (where rating = 1)::int, count(*) filter (where rating = 2)::int,
				count(*) filter (where rating = 3)::int, count(*) filter (where rating = 4)::int,
				count(*) filter (where rating = 5)::int
			from public.reviews where product_id = $1::uuid`, id).Scan(&total, &avg, &c1, &c2, &c3, &c4, &c5)
		if err != nil {
			return nil, err
		}
		return map[string]any{
			"summary": map[string]any{
				"average_rating": avg,
				"total_reviews":  total,
				"rating_counts":  map[string]int{"1": c1, "2": c2, "3": c3, "4": c4, "5": c5},
			},
			"items":       items,
			"has_more":    (page+1)*size < total,
			"total_count": total,
		}, nil
	})
}
