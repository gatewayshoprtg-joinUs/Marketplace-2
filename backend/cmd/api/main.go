package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"pasarlokal/backend/internal/api"
	"pasarlokal/backend/internal/auth"
	"pasarlokal/backend/internal/config"
	"pasarlokal/backend/internal/db"
	"pasarlokal/backend/internal/routing"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("konfigurasi: %v", err)
	}
	ctx := context.Background()

	d, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer d.Close()

	rp, err := routing.New(cfg.RoutingProvider, cfg.RoutingBaseURL, cfg.RoutingAPIKey)
	if err != nil {
		log.Fatalf("routing: %v", err)
	}

	srv := api.New(cfg, d, auth.NewVerifier(cfg.SupabaseURL, cfg.JWTSecret), rp)
	httpSrv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Printf("Pasar Lokal API (%s) mendengarkan di %s", cfg.Env, httpSrv.Addr)
		if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	sctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	_ = httpSrv.Shutdown(sctx)
}
