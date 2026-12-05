// Package db membuka pool Postgres Supabase dan menjalankan setiap request di dalam
// transaksi yang meniru PostgREST: role anon/authenticated + klaim JWT. Dengan begitu
// RLS, auth.uid(), RPC create_order/cancel_order, dan trigger tetap menjadi sumber kebenaran.
package db

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"pasarlokal/backend/internal/auth"
)

type DB struct{ Pool *pgxpool.Pool }

func Connect(ctx context.Context, url string) (*DB, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("DATABASE_URL tidak valid: %w", err)
	}
	// Wajib untuk pooler Supabase (transaction mode): tanpa prepared statement.
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	cfg.MaxConns = 10
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.HealthCheckPeriod = time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	pctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := pool.Ping(pctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("tidak bisa terhubung ke database: %w", err)
	}
	return &DB{Pool: pool}, nil
}

func (d *DB) Close() { d.Pool.Close() }

// Tx menjalankan fn dalam satu transaksi. c == nil berarti pengunjung anonim (role anon).
func (d *DB) Tx(ctx context.Context, c *auth.Claims, fn func(context.Context, pgx.Tx) error) error {
	tx, err := d.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(context.Background()) }()

	role, claims, sub := "anon", `{"role":"anon"}`, ""
	if c != nil {
		role, claims, sub = "authenticated", string(c.Raw), c.Sub
	}
	if _, err := tx.Exec(ctx,
		`select set_config('request.jwt.claims',$1,true),
		        set_config('request.jwt.claim.sub',$2,true),
		        set_config('request.jwt.claim.role',$3,true),
		        set_config('statement_timeout','8000',true)`,
		claims, sub, role); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "set local role "+role); err != nil {
		return err
	}
	if err := fn(ctx, tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
