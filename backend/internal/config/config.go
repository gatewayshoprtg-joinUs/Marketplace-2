package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port            string
	Env             string
	DatabaseURL     string
	SupabaseURL     string
	JWTSecret       string
	CORSOrigins     []string
	RoutingProvider string
	RoutingBaseURL  string
	RoutingAPIKey   string
	RatePublicRPM   int
	RateOrderRPM    int
	TrustProxy      bool
}

func get(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func atoi(key string, def int) int {
	v, err := strconv.Atoi(strings.TrimSpace(os.Getenv(key)))
	if err != nil || v < 0 {
		return def
	}
	return v
}

func Load() (*Config, error) {
	c := &Config{
		Port:            get("PORT", "8080"),
		Env:             get("APP_ENV", "development"),
		DatabaseURL:     strings.TrimSpace(os.Getenv("DATABASE_URL")),
		SupabaseURL:     strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/"),
		JWTSecret:       os.Getenv("SUPABASE_JWT_SECRET"),
		RoutingProvider: strings.ToLower(get("ROUTING_PROVIDER", "unconfigured")),
		RoutingBaseURL:  strings.TrimRight(strings.TrimSpace(os.Getenv("ROUTING_BASE_URL")), "/"),
		RoutingAPIKey:   os.Getenv("ROUTING_API_KEY"),
		RatePublicRPM:   atoi("RATE_LIMIT_PUBLIC_RPM", 120),
		RateOrderRPM:    atoi("RATE_LIMIT_ORDER_RPM", 20),
		TrustProxy:      strings.EqualFold(strings.TrimSpace(os.Getenv("TRUST_PROXY")), "true"),
	}
	for _, o := range strings.Split(os.Getenv("CORS_ALLOWED_ORIGINS"), ",") {
		o = strings.TrimRight(strings.TrimSpace(o), "/")
		if o == "" {
			continue
		}
		if o == "*" {
			return nil, errors.New("CORS_ALLOWED_ORIGINS tidak boleh berisi *")
		}
		c.CORSOrigins = append(c.CORSOrigins, o)
	}
	if c.DatabaseURL == "" {
		return nil, errors.New("DATABASE_URL wajib diisi")
	}
	if c.SupabaseURL == "" {
		return nil, errors.New("SUPABASE_URL wajib diisi")
	}
	return c, nil
}
