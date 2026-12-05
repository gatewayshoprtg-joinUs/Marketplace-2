package api

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"pasarlokal/backend/internal/auth"
)

const orderCols = `o.id,o.order_number,o.status,o.buyer_id,o.seller_id,o.recipient_name,o.recipient_phone,o.province,o.city,o.regency,o.district,o.village,o.postal_code,o.address_detail,o.street_address,o.house_number,o.landmark,o.latitude,o.longitude,o.notes,o.courier_note,o.subtotal_idr,o.shipping_fee_idr,o.total_cod_idr,o.shipping_status,o.route_distance_km,o.shipping_note,o.cod_confirmed,o.cancel_reason,o.tracking_number,o.payment_method,o.delivery_method,o.created_at,o.updated_at`

// orderSelect membangun SELECT pesanan + order_items (+ riwayat status) dalam bentuk JSON.
// Harga modal (cost_price_idr_snapshot) dan email aktor HANYA disertakan untuk admin.
func orderSelect(admin, withHistory bool) string {
	item := `'id',i.id,'order_id',i.order_id,'product_id',i.product_id,'qty',i.qty,'product_name_snapshot',i.product_name_snapshot,'product_image_snapshot',i.product_image_snapshot,'unit_snapshot',i.unit_snapshot,'variant_id',i.variant_id,'variant_name_snapshot',i.variant_name_snapshot,'price_idr_snapshot',i.price_idr_snapshot,'subtotal_idr',i.subtotal_idr`
	hist := `'id',h.id,'order_id',h.order_id,'old_status',h.old_status,'new_status',h.new_status,'actor_role',h.actor_role,'note',h.note,'created_at',h.created_at`
	if admin {
		item += `,'cost_price_idr_snapshot',i.cost_price_idr_snapshot`
		hist += `,'actor_email',h.actor_email`
	}
	q := `select ` + orderCols +
		`,(select coalesce(jsonb_agg(jsonb_build_object(` + item + `) order by i.id), '[]'::jsonb) from public.order_items i where i.order_id = o.id) as order_items`
	if withHistory {
		q += `,(select coalesce(jsonb_agg(jsonb_build_object(` + hist + `) order by h.created_at desc), '[]'::jsonb) from public.order_status_history h where h.order_id = o.id) as order_status_history`
	}
	return q + ` from public.orders o `
}

func buyerOrder(ctx context.Context, tx pgx.Tx, id string) (json.RawMessage, error) {
	return one(ctx, tx, orderSelect(false, true)+`where o.id = $1::uuid and o.buyer_id = auth.uid()`, id)
}

type orderItemIn struct {
	ProductID   string  `json:"product_id"`
	VariantID   string  `json:"variant_id"`
	VariantName string  `json:"variant_name"`
	Quantity    float64 `json:"quantity"`
}

// orderIn: route_distance_km & shipping_status dari klien SENGAJA diabaikan.
// Jarak dihitung server (routing provider); ongkir dihitung ulang di RPC create_order dari store_settings.
type orderIn struct {
	SellerID    string        `json:"seller_id"`
	Items       []orderItemIn `json:"items"`
	Address     addressIn     `json:"address"`
	CourierNote string        `json:"courier_note"`
}

func (s *Server) createOrder(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in orderIn
	if err := decode(r, &in); err != nil {
		return err
	}
	if !isUUID(in.SellerID) {
		return bad("Penjual produk tidak ditemukan untuk pesanan ini.")
	}
	if len(in.Items) == 0 {
		return bad("Keranjang belanja masih kosong.")
	}
	if len(in.Items) > 50 {
		return bad("Maksimal 50 baris produk per pesanan.")
	}
	items := make([]map[string]any, 0, len(in.Items))
	for _, it := range in.Items {
		if !isUUID(it.ProductID) {
			return bad("Produk tidak valid.")
		}
		if it.Quantity < 1 || it.Quantity > 999 {
			return bad("Jumlah produk harus antara 1 dan 999.")
		}
		m := map[string]any{"product_id": it.ProductID, "quantity": clampInt(it.Quantity, 1, 999)}
		if v := str(it.VariantID, 64); v != "" {
			m["variant_id"] = v
		}
		if v := str(it.VariantName, 100); v != "" {
			m["variant_name"] = v
		}
		items = append(items, m)
	}
	a, err := normalizeAddress(in.Address)
	if err != nil {
		return err
	}
	addr := map[string]any{
		"recipient_name": a.Name, "recipient_phone": a.Phone, "phone": a.Phone,
		"province": a.Province, "city": a.City, "regency": a.City, "district": a.District,
		"postal_code": a.Postal, "address_detail": a.Detail, "street_address": a.Detail,
	}
	if a.Lat != nil {
		addr["latitude"], addr["longitude"] = *a.Lat, *a.Lon
	}
	note := str(in.CourierNote, 500)

	// Jarak rute dihitung di server. Gagal/tidak dikonfigurasi => RPC memakai jarak garis lurus
	// sebagai batas bawah dan pesanan ditandai pending_confirmation agar admin memverifikasi ongkir.
	var distKm *float64
	shippingStatus := "pending_confirmation"
	if s.Routing != nil && a.Lat != nil {
		var slat, slon *float64
		err := s.DB.Tx(r.Context(), nil, func(ctx context.Context, tx pgx.Tx) error {
			return tx.QueryRow(ctx, `select latitude, longitude from public.store_settings where id = 1`).Scan(&slat, &slon)
		})
		if err != nil {
			return err
		}
		if slat != nil && slon != nil {
			rctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			km, rerr := s.Routing.DistanceKM(rctx, *slat, *slon, *a.Lat, *a.Lon)
			cancel()
			if rerr != nil {
				log.Printf("routing gagal, memakai jarak garis lurus: %v", rerr)
			} else if km > 0 {
				distKm = &km
				shippingStatus = "calculated"
			}
		}
	}

	return s.run(w, r, c, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (any, error) {
		var id string
		err := tx.QueryRow(ctx, `select public.create_order(
				p_seller_id => $1::uuid, p_items => $2::jsonb, p_address => $3::jsonb, p_notes => $4::text,
				p_route_distance_km => $5::numeric, p_shipping_status => $6::text)::text`,
			in.SellerID, jsonText(items), jsonText(addr), note, distKm, shippingStatus).Scan(&id)
		if err != nil {
			return nil, err
		}
		return buyerOrder(ctx, tx, id)
	})
}

func (s *Server) listMyOrders(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	page, size := paging(r.URL.Query(), 20)
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		total, err := count(ctx, tx, "public.orders o where o.buyer_id = auth.uid()")
		if err != nil {
			return nil, err
		}
		items, err := many(ctx, tx,
			orderSelect(false, false)+`where o.buyer_id = auth.uid() order by o.created_at desc limit $1 offset $2`,
			"t.created_at desc", size, page*size)
		if err != nil {
			return nil, err
		}
		return pageResp{Items: items, Total: total, HasMore: (page+1)*size < total, Page: page, PageSize: size}, nil
	})
}

func (s *Server) getMyOrder(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return buyerOrder(ctx, tx, id)
	})
}

// cancelMyOrder memakai RPC cancel_order (mengembalikan stok produk & varian secara atomik).
func (s *Server) cancelMyOrder(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	reason := str(in.Reason, 300)
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		if _, err := buyerOrder(ctx, tx, id); err != nil { // 404 bila bukan pesanan milik sendiri
			return nil, err
		}
		if _, err := tx.Exec(ctx, `select public.cancel_order($1::uuid, nullif($2::text, ''))`, id, reason); err != nil {
			return nil, err
		}
		return buyerOrder(ctx, tx, id)
	})
}

// ---------- ulasan ----------

type eligibility struct {
	CanReview       bool            `json:"can_review"`
	HasCompleted    bool            `json:"has_completed_order"`
	EligibleOrderID string          `json:"eligible_order_id,omitempty"`
	AlreadyReviewed bool            `json:"already_reviewed,omitempty"`
	Remaining       *int            `json:"remaining_review_quota,omitempty"`
	Reason          string          `json:"reason,omitempty"`
	Existing        json.RawMessage `json:"existing_review,omitempty"`
}

func checkEligibility(ctx context.Context, tx pgx.Tx, pid, orderID string) (*eligibility, error) {
	rows, err := tx.Query(ctx, `select x.id::text,
			exists (select 1 from public.reviews r where r.order_id = x.id and r.product_id = $1::uuid and r.buyer_id = auth.uid())
		from (select distinct o.id, o.created_at from public.orders o
			join public.order_items i on i.order_id = o.id
			where o.buyer_id = auth.uid() and o.status = 'selesai' and i.product_id = $1::uuid
			  and ($2::text = '' or o.id::text = $2)) x
		order by x.created_at desc limit 100`, pid, orderID)
	if err != nil {
		return nil, err
	}
	completed, free, firstFree := 0, 0, ""
	for rows.Next() {
		var id string
		var reviewed bool
		if err := rows.Scan(&id, &reviewed); err != nil {
			rows.Close()
			return nil, err
		}
		completed++
		if !reviewed {
			free++
			if firstFree == "" {
				firstFree = id
			}
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	zero := 0
	switch {
	case completed == 0:
		return &eligibility{Reason: "Ulasan hanya dapat ditulis setelah pesanan berstatus selesai."}, nil
	case free == 0:
		e := &eligibility{HasCompleted: true, AlreadyReviewed: true, Remaining: &zero,
			Reason: "Anda sudah memberikan ulasan untuk pesanan selesai produk ini."}
		ex, err := one(ctx, tx, `select `+reviewCols+` from public.reviews where product_id = $1::uuid and buyer_id = auth.uid() order by created_at desc limit 1`, pid)
		if err == nil {
			e.Existing = ex
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
		return e, nil
	}
	return &eligibility{CanReview: true, HasCompleted: true, EligibleOrderID: firstFree,
		AlreadyReviewed: free < completed, Remaining: &free}, nil
}

func (s *Server) reviewEligibility(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	pid, err := pathID(r)
	if err != nil {
		return err
	}
	orderID := str(r.URL.Query().Get("order_id"), 64)
	if orderID != "" && !isUUID(orderID) {
		return bad("ID pesanan tidak valid.")
	}
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return checkEligibility(ctx, tx, pid, orderID)
	})
}

func (s *Server) submitReview(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	pid, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		OrderID    string   `json:"order_id"`
		Rating     float64  `json:"rating"`
		Comment    string   `json:"comment"`
		ImagePaths []string `json:"image_paths"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	rating := clampInt(in.Rating, 0, 5)
	if rating < 1 {
		return bad("Pilih rating 1 sampai 5.")
	}
	orderID := str(in.OrderID, 64)
	if orderID != "" && !isUUID(orderID) {
		return bad("ID pesanan tidak valid.")
	}
	paths := make([]string, 0, 3)
	for _, p := range in.ImagePaths {
		if p = str(p, 500); p != "" {
			paths = append(paths, p)
		}
		if len(paths) == 3 {
			break
		}
	}
	comment := str(in.Comment, 1000)

	return s.run(w, r, c, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (any, error) {
		e, err := checkEligibility(ctx, tx, pid, orderID)
		if err != nil {
			return nil, err
		}
		if !e.CanReview {
			return nil, bad(e.Reason)
		}
		var name string
		err = tx.QueryRow(ctx, `select coalesce(full_name, '') from public.profiles where id = auth.uid()`).Scan(&name)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
		if name = strings.TrimSpace(name); name == "" {
			if i := strings.Index(c.Email, "@"); i > 0 {
				name = c.Email[:i]
			} else {
				name = "Pembeli"
			}
		}
		return one(ctx, tx, `insert into public.reviews
			(order_id, product_id, buyer_id, reviewer_name, rating, comment, image_paths, verified_purchase)
			values ($1::uuid, $2::uuid, auth.uid(), $3, $4::int, $5, array(select jsonb_array_elements_text($6::jsonb)), true)
			returning `+reviewCols,
			e.EligibleOrderID, pid, str(name, 100), rating, comment, jsonText(paths))
	})
}
