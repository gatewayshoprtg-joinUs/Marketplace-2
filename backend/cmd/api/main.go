package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"

	"pasarlokal-api/internal/config"
	"pasarlokal-api/internal/handlers"
	"pasarlokal-api/internal/middleware"
	"pasarlokal-api/internal/repository"
	"pasarlokal-api/internal/routing"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("gagal memuat konfigurasi", "err", err.Error())
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		logger.Error("gagal mem-parsing konfigurasi koneksi database")
		os.Exit(1)
	}
	poolCfg.MaxConns = int32(cfg.DBMaxConns)
	if cfg.DBMinConns > 0 && cfg.DBMinConns <= cfg.DBMaxConns {
		poolCfg.MinConns = int32(cfg.DBMinConns)
	}
	poolCfg.MaxConnLifetime = time.Duration(cfg.DBMaxConnLifetimeMin) * time.Minute
	poolCfg.MaxConnIdleTime = 5 * time.Minute
	poolCfg.HealthCheckPeriod = 30 * time.Second

	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		logger.Error("gagal menginisialisasi koneksi database")
		os.Exit(1)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		logger.Error("database tidak merespons saat startup")
		os.Exit(1)
	}

	store := repository.NewPostgresStore(pool)
	routeProvider := routing.NewProviderFromConfig(cfg)
	verifier := middleware.NewTokenVerifier(cfg)
	api := handlers.NewAPI(store, routeProvider, logger)

	publicRL := middleware.NewIPRateLimiter(cfg.RateLimitPublicRPM)
	orderRL := middleware.NewIPRateLimiter(cfg.RateLimitOrderRPM)

	r := buildRouter(cfg, verifier, api, publicRL, orderRL, logger)

	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      r,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	go func() {
		logger.Info("server_started", "port", cfg.Port, "routing_provider", routeProvider.Name())
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("server_error", "err", err.Error())
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	_ = srv.Shutdown(shutdownCtx)
	logger.Info("server_stopped")
}

func buildRouter(
	cfg *config.Config,
	verifier *middleware.TokenVerifier,
	api *handlers.API,
	publicRL *middleware.IPRateLimiter,
	orderRL *middleware.IPRateLimiter,
	logger *slog.Logger,
) http.Handler {
	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.Recoverer)
	r.Use(chimw.Timeout(12 * time.Second))
	r.Use(middleware.SafeLogger(logger))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	// Health check publik
	r.Get("/health", api.Health)

	// Endpoint publik (dengan rate limit)
	r.Group(func(pr chi.Router) {
		pr.Use(publicRL.Middleware)
		pr.Get("/api/store/config", api.GetPublicStoreConfig)
		pr.Get("/api/categories", api.ListCategories)
		pr.Get("/api/products", api.ListProducts)
		pr.Get("/api/products/{id}", api.GetProduct)
		pr.Get("/api/products/{id}/reviews", api.ListProductReviews)
	})

	// Endpoint privat (wajib login Supabase Auth Bearer token)
	r.Group(func(authR chi.Router) {
		authR.Use(middleware.RequireAuth(verifier))

		authR.Get("/api/me", api.GetMe)
		authR.Put("/api/me", api.UpdateMe)
		authR.Delete("/api/me", api.DeleteMe)

		authR.Get("/api/addresses", api.ListAddresses)
		authR.Post("/api/addresses", api.CreateAddress)
		authR.Put("/api/addresses/{id}", api.UpdateAddress)
		authR.Delete("/api/addresses/{id}", api.DeleteAddress)

		authR.With(orderRL.Middleware).Post("/api/checkout/quote", api.CheckoutQuote)
		authR.With(orderRL.Middleware).Post("/api/orders", api.CreateOrder)
		authR.Get("/api/orders", api.ListMyOrders)
		authR.Get("/api/orders/{id}", api.GetMyOrder)
		authR.Post("/api/orders/{id}/cancel", api.CancelMyOrder)
		authR.Get("/api/products/{id}/review-eligibility", api.GetProductReviewEligibility)
		authR.Post("/api/products/{id}/reviews", api.UpsertProductReview)

		// Endpoint Admin tunggal (hanya ADMIN_EMAIL terverifikasi backend)
		authR.Route("/api/admin", func(adm chi.Router) {
			adm.Use(middleware.RequireAdmin)

			adm.Get("/dashboard", api.AdminDashboard)

			adm.Get("/products", api.AdminListProducts)
			adm.Post("/products", api.AdminCreateProduct)
			adm.Put("/products/{id}", api.AdminUpdateProduct)
			adm.Delete("/products/{id}", api.AdminDeleteProduct)

			adm.Get("/categories", api.AdminListCategories)
			adm.Post("/categories", api.AdminCreateCategory)
			adm.Put("/categories/{id}", api.AdminUpdateCategory)
			adm.Delete("/categories/{id}", api.AdminDeleteCategory)

			adm.Get("/orders", api.AdminListOrders)
			adm.Get("/orders/{id}", api.AdminGetOrder)
			adm.Put("/orders/{id}/shipping", api.AdminSetOrderShipping)
			adm.Put("/orders/{id}/status", api.AdminUpdateOrderStatus)

			adm.Get("/store-settings", api.AdminGetStoreSettings)
			adm.Put("/store-settings", api.AdminUpdateStoreSettings)
		})
	})

	return r
}
