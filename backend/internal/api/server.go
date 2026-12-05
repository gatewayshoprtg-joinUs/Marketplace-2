// Package api berisi HTTP handler. Semua data dibaca/ditulis lewat Postgres Supabase dengan
// identitas pemanggil (role anon/authenticated + klaim JWT), sehingga RLS tetap berlaku.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"pasarlokal/backend/internal/auth"
	"pasarlokal/backend/internal/config"
	"pasarlokal/backend/internal/db"
	"pasarlokal/backend/internal/routing"
)

type Server struct {
	Cfg      *config.Config
	DB       *db.DB
	Verifier *auth.Verifier
	Routing  routing.Provider // nil bila ROUTING_PROVIDER=unconfigured

	pubLimit   *limiter
	orderLimit *limiter
}

func New(cfg *config.Config, d *db.DB, v *auth.Verifier, rp routing.Provider) *Server {
	return &Server{
		Cfg: cfg, DB: d, Verifier: v, Routing: rp,
		pubLimit:   newLimiter(cfg.RatePublicRPM),
		orderLimit: newLimiter(cfg.RateOrderRPM),
	}
}

type handler func(w http.ResponseWriter, r *http.Request, c *auth.Claims) error

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	pub := func(h handler) http.HandlerFunc { return s.wrap(s.pubLimit, false, h) }
	usr := func(h handler) http.HandlerFunc { return s.wrap(s.pubLimit, true, h) }
	ord := func(h handler) http.HandlerFunc { return s.wrap(s.orderLimit, true, h) }

	mux.HandleFunc("GET /healthz", s.health)

	// Publik (role anon)
	mux.HandleFunc("GET /api/v1/store", pub(s.getStore))
	mux.HandleFunc("GET /api/v1/venues", pub(s.listVenues))
	mux.HandleFunc("GET /api/v1/categories", pub(s.listCategories))
	mux.HandleFunc("GET /api/v1/products", pub(s.listProducts))
	mux.HandleFunc("GET /api/v1/products/{id}", pub(s.getProduct))
	mux.HandleFunc("GET /api/v1/products/{id}/reviews", pub(s.listReviews))

	// Pengguna login (role authenticated)
	mux.HandleFunc("GET /api/v1/me", usr(s.getMe))
	mux.HandleFunc("PATCH /api/v1/me", usr(s.patchMe))
	mux.HandleFunc("GET /api/v1/addresses", usr(s.listAddresses))
	mux.HandleFunc("POST /api/v1/addresses", usr(s.createAddress))
	mux.HandleFunc("PUT /api/v1/addresses/{id}", usr(s.updateAddress))
	mux.HandleFunc("DELETE /api/v1/addresses/{id}", usr(s.deleteAddress))
	mux.HandleFunc("GET /api/v1/orders", usr(s.listMyOrders))
	mux.HandleFunc("POST /api/v1/orders", ord(s.createOrder))
	mux.HandleFunc("GET /api/v1/orders/{id}", usr(s.getMyOrder))
	mux.HandleFunc("POST /api/v1/orders/{id}/cancel", ord(s.cancelMyOrder))
	mux.HandleFunc("GET /api/v1/products/{id}/review-eligibility", usr(s.reviewEligibility))
	mux.HandleFunc("POST /api/v1/products/{id}/reviews", ord(s.submitReview))

	// Admin (diverifikasi lewat public.is_admin())
	mux.HandleFunc("GET /api/v1/admin/dashboard", usr(s.adminDashboard))
	mux.HandleFunc("GET /api/v1/admin/orders", usr(s.adminListOrders))
	mux.HandleFunc("PATCH /api/v1/admin/orders/{id}/status", usr(s.adminUpdateOrderStatus))
	mux.HandleFunc("GET /api/v1/admin/products", usr(s.adminListProducts))
	mux.HandleFunc("POST /api/v1/admin/products", usr(s.adminCreateProduct))
	mux.HandleFunc("PUT /api/v1/admin/products/{id}", usr(s.adminUpdateProduct))
	mux.HandleFunc("DELETE /api/v1/admin/products/{id}", usr(s.adminDeleteProduct))
	mux.HandleFunc("GET /api/v1/admin/categories", usr(s.adminListCategories))
	mux.HandleFunc("POST /api/v1/admin/categories", usr(s.adminCreateCategory))
	mux.HandleFunc("PUT /api/v1/admin/categories/{id}", usr(s.adminUpdateCategory))
	mux.HandleFunc("DELETE /api/v1/admin/categories/{id}", usr(s.adminDeleteCategory))
	mux.HandleFunc("GET /api/v1/admin/venues", usr(s.adminListVenues))
	mux.HandleFunc("POST /api/v1/admin/venues", usr(s.adminCreateVenue))
	mux.HandleFunc("PUT /api/v1/admin/venues/{id}", usr(s.adminUpdateVenue))
	mux.HandleFunc("DELETE /api/v1/admin/venues/{id}", usr(s.adminDeleteVenue))
	mux.HandleFunc("PUT /api/v1/admin/store", usr(s.adminUpdateStore))

	return recoverer(secureHeaders(s.cors(mux)))
}

// ---------- error & JSON ----------

type apiError struct {
	Status  int
	Message string
}

func (e *apiError) Error() string { return e.Message }

func bad(msg string) error      { return &apiError{http.StatusBadRequest, msg} }
func conflict(msg string) error { return &apiError{http.StatusConflict, msg} }

func mapErr(err error) *apiError {
	var ae *apiError
	if errors.As(err, &ae) {
		return ae
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return &apiError{http.StatusNotFound, "Data tidak ditemukan."}
	}
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return &apiError{http.StatusGatewayTimeout, "Permintaan terlalu lama diproses. Coba lagi."}
	}
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		switch pe.Code {
		case "42501":
			return &apiError{http.StatusForbidden, "Akses ditolak: Anda tidak memiliki izin untuk melakukan tindakan atau melihat data ini."}
		case "P0001": // RAISE EXCEPTION dari RPC create_order / cancel_order (pesan bisnis berbahasa Indonesia)
			return &apiError{http.StatusBadRequest, pe.Message}
		case "23505":
			return &apiError{http.StatusConflict, "Data yang sama sudah tercatat sebelumnya."}
		case "23503":
			return &apiError{http.StatusConflict, "Data masih terhubung dengan catatan lain dan tidak dapat diubah atau dihapus."}
		case "23502", "23514", "22P02", "22003", "22007", "22001":
			return &apiError{http.StatusBadRequest, "Data yang dikirim tidak valid."}
		case "57014":
			return &apiError{http.StatusServiceUnavailable, "Permintaan terlalu lama diproses. Coba lagi."}
		}
	}
	log.Printf("internal error: %v", err)
	return &apiError{http.StatusInternalServerError, "Terjadi gangguan pada server. Coba beberapa saat lagi."}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, e *apiError) {
	writeJSON(w, e.Status, map[string]string{"error": e.Message})
}

func decode(r *http.Request, dst any) error {
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil && !errors.Is(err, io.EOF) {
		return bad("Format data permintaan tidak valid.")
	}
	return nil
}

// ---------- wrapper & eksekusi ----------

func bearer(r *http.Request) string {
	h := r.Header.Get("Authorization")
	if len(h) > 7 && strings.EqualFold(h[:7], "bearer ") {
		return strings.TrimSpace(h[7:])
	}
	return ""
}

func (s *Server) wrap(lim *limiter, needAuth bool, h handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !lim.allow(s.clientIP(r)) {
			writeErr(w, &apiError{http.StatusTooManyRequests, "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi."})
			return
		}
		var claims *auth.Claims
		if needAuth {
			tok := bearer(r)
			if tok == "" {
				writeErr(w, &apiError{http.StatusUnauthorized, "Silakan masuk terlebih dahulu untuk melanjutkan."})
				return
			}
			c, err := s.Verifier.Verify(r.Context(), tok)
			if err != nil {
				writeErr(w, &apiError{http.StatusUnauthorized, "Sesi masuk Anda telah berakhir. Silakan masuk kembali."})
				return
			}
			claims = c
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		if err := h(w, r, claims); err != nil {
			writeErr(w, mapErr(err))
		}
	}
}

type txFn func(ctx context.Context, tx pgx.Tx) (any, error)

func (s *Server) run(w http.ResponseWriter, r *http.Request, c *auth.Claims, status int, fn txFn) error {
	return s.exec(w, r, c, status, false, fn)
}

// runAdmin memastikan pemanggil admin (public.is_admin()) lalu berpindah ke role service_role
// agar kolom sensitif (harga modal) tetap terbaca walau hak akses anon/authenticated dicabut.
// auth.uid() tetap berasal dari klaim JWT pemanggil.
func (s *Server) runAdmin(w http.ResponseWriter, r *http.Request, c *auth.Claims, status int, fn txFn) error {
	return s.exec(w, r, c, status, true, fn)
}

func (s *Server) exec(w http.ResponseWriter, r *http.Request, c *auth.Claims, status int, admin bool, fn txFn) error {
	var res any
	err := s.DB.Tx(r.Context(), c, func(ctx context.Context, tx pgx.Tx) error {
		if admin {
			var ok bool
			if err := tx.QueryRow(ctx, `select public.is_admin()`).Scan(&ok); err != nil {
				return err
			}
			if !ok {
				return &apiError{http.StatusForbidden, "Akses ditolak: hanya admin yang dapat melakukan tindakan ini."}
			}
			if _, err := tx.Exec(ctx, "set local role service_role"); err != nil {
				return err
			}
		}
		var e error
		res, e = fn(ctx, tx)
		return e
	})
	if err != nil {
		return err
	}
	if status == http.StatusNoContent {
		w.WriteHeader(status)
		return nil
	}
	writeJSON(w, status, res)
	return nil
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.DB.Pool.Ping(ctx); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "db_unreachable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// ---------- middleware ----------

func (s *Server) clientIP(r *http.Request) string {
	if s.Cfg.TrustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			return strings.TrimSpace(parts[len(parts)-1]) // entri yang ditambahkan proxy tepercaya
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (s *Server) cors(next http.Handler) http.Handler {
	allowed := map[string]bool{}
	for _, o := range s.Cfg.CORSOrigins {
		allowed[o] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && allowed[origin] {
			h := w.Header()
			h.Set("Access-Control-Allow-Origin", origin)
			h.Add("Vary", "Origin")
			h.Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
			h.Set("Access-Control-Allow-Headers", "Authorization,Content-Type")
			h.Set("Access-Control-Max-Age", "600")
		}
		if r.Method == http.MethodOptions {
			if origin != "" && !allowed[origin] {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func secureHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store") // handler publik boleh menimpa
		next.ServeHTTP(w, r)
	})
}

func recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				log.Printf("panic: %v", rec)
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Terjadi gangguan pada server. Coba beberapa saat lagi."})
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// Token bucket per IP (in-memory; untuk multi-instance gunakan limiter di proxy/CDN).
type bucket struct {
	tokens float64
	last   time.Time
}

type limiter struct {
	mu  sync.Mutex
	rpm float64
	m   map[string]*bucket
}

func newLimiter(rpm int) *limiter {
	if rpm <= 0 {
		return nil
	}
	l := &limiter{rpm: float64(rpm), m: map[string]*bucket{}}
	go func() {
		for range time.Tick(5 * time.Minute) {
			l.mu.Lock()
			for k, b := range l.m {
				if time.Since(b.last) > 10*time.Minute {
					delete(l.m, k)
				}
			}
			l.mu.Unlock()
		}
	}()
	return l
}

func (l *limiter) allow(key string) bool {
	if l == nil {
		return true
	}
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	b, ok := l.m[key]
	if !ok {
		b = &bucket{tokens: l.rpm, last: now}
		l.m[key] = b
	}
	b.tokens = math.Min(l.rpm, b.tokens+now.Sub(b.last).Seconds()*l.rpm/60)
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}
