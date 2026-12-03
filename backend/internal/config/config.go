package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port                 string
	AppEnv               string
	DatabaseURL          string
	DBMaxConns           int
	DBMinConns           int
	DBMaxConnLifetimeMin int
	SupabaseURL          string
	SupabaseJWTSecret    string
	AdminEmail           string
	CORSAllowedOrigins   []string
	RoutingProvider      string
	RoutingBaseURL       string
	RoutingAPIKey        string
	RateLimitPublicRPM   int
	RateLimitOrderRPM    int
}

func Load() (*Config, error) {
	port := getEnv("PORT", "8080")
	appEnv := getEnv("APP_ENV", "development")
	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		return nil, fmt.Errorf("DATABASE_URL wajib diisi pada environment variable")
	}

	supabaseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/")
	jwtSecret := strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET"))
	if supabaseURL == "" && jwtSecret == "" {
		return nil, fmt.Errorf("SUPABASE_URL atau SUPABASE_JWT_SECRET wajib diisi untuk verifikasi token Auth")
	}

	adminEmail := strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_EMAIL")))
	if adminEmail == "" {
		return nil, fmt.Errorf("ADMIN_EMAIL wajib diisi untuk menentukan akun admin tunggal")
	}

	originsRaw := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS"))
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		trimmed := strings.TrimSpace(o)
		if trimmed != "" && trimmed != "*" {
			origins = append(origins, trimmed)
		}
	}
	if len(origins) == 0 {
		origins = []string{"http://localhost:3000"}
	}

	return &Config{
		Port:                 port,
		AppEnv:               appEnv,
		DatabaseURL:          dbURL,
		DBMaxConns:           getEnvInt("DB_MAX_CONNS", 50),
		DBMinConns:           getEnvInt("DB_MIN_CONNS", 5),
		DBMaxConnLifetimeMin: getEnvInt("DB_MAX_CONN_LIFETIME_MIN", 30),
		SupabaseURL:          supabaseURL,
		SupabaseJWTSecret:    jwtSecret,
		AdminEmail:           adminEmail,
		CORSAllowedOrigins:   origins,
		RoutingProvider:      strings.ToLower(getEnv("ROUTING_PROVIDER", "unconfigured")),
		RoutingBaseURL:       strings.TrimRight(strings.TrimSpace(os.Getenv("ROUTING_BASE_URL")), "/"),
		RoutingAPIKey:        strings.TrimSpace(os.Getenv("ROUTING_API_KEY")),
		RateLimitPublicRPM:   getEnvInt("RATE_LIMIT_PUBLIC_RPM", 120),
		RateLimitOrderRPM:    getEnvInt("RATE_LIMIT_ORDER_RPM", 20),
	}, nil
}

func getEnv(key, fallback string) string {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	return val
}

func getEnvInt(key string, fallback int) int {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	n, err := strconv.Atoi(val)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}
