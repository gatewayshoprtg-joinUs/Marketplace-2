package middleware

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/time/rate"

	"pasarlokal-api/internal/config"
)

type contextKey string

const UserContextKey contextKey = "auth_user"

type AuthUser struct {
	ID       uuid.UUID
	Email    string
	FullName string
	IsAdmin  bool
}

type TokenVerifier struct {
	supabaseURL string
	jwtSecret   string
	adminEmail  string
	httpClient  *http.Client

	mu        sync.RWMutex
	jwksMu    sync.Mutex
	jwksKeys  map[string]any
	jwksUntil time.Time
}

func NewTokenVerifier(cfg *config.Config) *TokenVerifier {
	return &TokenVerifier{
		supabaseURL: cfg.SupabaseURL,
		jwtSecret:   cfg.SupabaseJWTSecret,
		adminEmail:  strings.ToLower(cfg.AdminEmail),
		httpClient:  &http.Client{Timeout: 5 * time.Second},
		jwksKeys:    make(map[string]any),
	}
}

func (v *TokenVerifier) VerifyToken(ctx context.Context, tokenStr string) (*AuthUser, error) {
	claims := jwt.MapClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
		switch t.Method.(type) {
		case *jwt.SigningMethodHMAC:
			if v.jwtSecret == "" {
				return nil, errors.New("verifikasi HS256 tidak aktif")
			}
			return []byte(v.jwtSecret), nil
		case *jwt.SigningMethodRSA, *jwt.SigningMethodECDSA:
			kid, _ := t.Header["kid"].(string)
			return v.getPublicKey(ctx, kid)
		default:
			return nil, fmt.Errorf("algoritma token tidak didukung: %v", t.Header["alg"])
		}
	})
	if err != nil || !token.Valid {
		return nil, errors.New("token tidak valid atau sudah kedaluwarsa")
	}

	subStr, _ := claims["sub"].(string)
	uid, err := uuid.Parse(subStr)
	if err != nil {
		return nil, errors.New("identitas pengguna pada token tidak valid")
	}

	email, _ := claims["email"].(string)
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" {
		return nil, errors.New("email pengguna pada token tidak ditemukan")
	}

	fullName := ""
	if meta, ok := claims["user_metadata"].(map[string]any); ok {
		if n, ok := meta["full_name"].(string); ok {
			fullName = strings.TrimSpace(n)
		} else if n, ok := meta["name"].(string); ok {
			fullName = strings.TrimSpace(n)
		}
	}

	return &AuthUser{
		ID:       uid,
		Email:    email,
		FullName: fullName,
		// Hak admin ditentukan HANYA oleh backend berdasarkan ADMIN_EMAIL, tidak pernah dari klaim frontend.
		IsAdmin: email == v.adminEmail,
	}, nil
}

func (v *TokenVerifier) getPublicKey(ctx context.Context, kid string) (any, error) {
	v.mu.RLock()
	if time.Now().Before(v.jwksUntil) {
		if k, ok := v.jwksKeys[kid]; ok {
			v.mu.RUnlock()
			return k, nil
		}
	}
	v.mu.RUnlock()

	if v.supabaseURL == "" {
		return nil, errors.New("SUPABASE_URL belum dikonfigurasi untuk JWKS")
	}

	v.jwksMu.Lock()
	defer v.jwksMu.Unlock()

	// Double-check setelah memperoleh lock agar tidak terjadi request JWKS berulang secara bersamaan.
	v.mu.RLock()
	if time.Now().Before(v.jwksUntil) {
		if k, ok := v.jwksKeys[kid]; ok {
			v.mu.RUnlock()
			return k, nil
		}
	}
	v.mu.RUnlock()

	jwksURL := v.supabaseURL + "/auth/v1/.well-known/jwks.json"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, jwksURL, nil)
	if err != nil {
		return nil, err
	}
	resp, err := v.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("JWKS mengembalikan status HTTP %d", resp.StatusCode)
	}

	var jwks struct {
		Keys []struct {
			Kid string `json:"kid"`
			Kty string `json:"kty"`
			Crv string `json:"crv"`
			N   string `json:"n"`
			E   string `json:"e"`
			X   string `json:"x"`
			Y   string `json:"y"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 256*1024)).Decode(&jwks); err != nil {
		return nil, err
	}

	parsed := make(map[string]any)
	for _, k := range jwks.Keys {
		switch k.Kty {
		case "RSA":
			if pub, err := parseRSAPublicKey(k.N, k.E); err == nil {
				parsed[k.Kid] = pub
			}
		case "EC":
			if pub, err := parseECPublicKey(k.Crv, k.X, k.Y); err == nil {
				parsed[k.Kid] = pub
			}
		}
	}

	v.mu.Lock()
	v.jwksKeys = parsed
	v.jwksUntil = time.Now().Add(15 * time.Minute)
	v.mu.Unlock()

	if key, ok := parsed[kid]; ok {
		return key, nil
	}
	return nil, errors.New("kunci publik JWKS tidak ditemukan")
}

func parseRSAPublicKey(nStr, eStr string) (*rsa.PublicKey, error) {
	nBytes, err := base64.RawURLEncoding.DecodeString(nStr)
	if err != nil {
		return nil, err
	}
	eBytes, err := base64.RawURLEncoding.DecodeString(eStr)
	if err != nil {
		return nil, err
	}
	n := new(big.Int).SetBytes(nBytes)
	e := int(new(big.Int).SetBytes(eBytes).Int64())
	return &rsa.PublicKey{N: n, E: e}, nil
}

func parseECPublicKey(crv, xStr, yStr string) (*ecdsa.PublicKey, error) {
	xBytes, err := base64.RawURLEncoding.DecodeString(xStr)
	if err != nil {
		return nil, err
	}
	yBytes, err := base64.RawURLEncoding.DecodeString(yStr)
	if err != nil {
		return nil, err
	}
	var curve elliptic.Curve
	switch crv {
	case "P-256":
		curve = elliptic.P256()
	case "P-384":
		curve = elliptic.P384()
	default:
		return nil, errors.New("kurva EC tidak didukung")
	}
	return &ecdsa.PublicKey{
		Curve: curve,
		X:     new(big.Int).SetBytes(xBytes),
		Y:     new(big.Int).SetBytes(yBytes),
	}, nil
}

// RequireAuth memvalidasi Bearer token Supabase Auth dan menyuntikkan AuthUser ke context.
func RequireAuth(verifier *TokenVerifier) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
			if !strings.HasPrefix(authHeader, "Bearer ") {
				writeJSONError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Silakan masuk dengan Google terlebih dahulu.")
				return
			}
			tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
			if tokenStr == "" {
				writeJSONError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Token autentikasi tidak ditemukan.")
				return
			}
			user, err := verifier.VerifyToken(r.Context(), tokenStr)
			if err != nil {
				writeJSONError(w, http.StatusUnauthorized, "INVALID_TOKEN", "Sesi login Anda tidak valid atau sudah berakhir.")
				return
			}
			ctx := context.WithValue(r.Context(), UserContextKey, user)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// RequireAdmin menolak siapa pun selain akun ADMIN_EMAIL yang terverifikasi.
func RequireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, ok := GetAuthUser(r.Context())
		if !ok {
			writeJSONError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Autentikasi diperlukan.")
			return
		}
		if !user.IsAdmin {
			writeJSONError(w, http.StatusForbidden, "FORBIDDEN", "Akses ditolak. Halaman ini khusus admin toko.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func GetAuthUser(ctx context.Context) (*AuthUser, bool) {
	u, ok := ctx.Value(UserContextKey).(*AuthUser)
	return u, ok && u != nil
}

// SafeLogger mencatat method, path, status, dan durasi tanpa token atau alamat lengkap.
func SafeLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			ww := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(ww, r)
			logger.Info("http_request",
				"method", r.Method,
				"path", r.URL.Path,
				"status", ww.status,
				"duration_ms", time.Since(start).Milliseconds(),
			)
		})
	}
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (sr *statusRecorder) WriteHeader(code int) {
	sr.status = code
	sr.ResponseWriter.WriteHeader(code)
}

const maxIPRateLimitVisitors = 50000

// IPRateLimiter memberikan pembatasan laju permintaan per alamat IP dengan batas memori aman.
type IPRateLimiter struct {
	mu       sync.Mutex
	visitors map[string]*visitorLimiter
	rate     rate.Limit
	burst    int
}

type visitorLimiter struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

func NewIPRateLimiter(rpm int) *IPRateLimiter {
	rl := &IPRateLimiter{
		visitors: make(map[string]*visitorLimiter),
		rate:     rate.Limit(float64(rpm) / 60.0),
		burst:    max(5, rpm/6),
	}
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			rl.mu.Lock()
			rl.evictExpiredLocked()
			rl.mu.Unlock()
		}
	}()
	return rl
}

func (rl *IPRateLimiter) evictExpiredLocked() {
	for ip, v := range rl.visitors {
		if time.Since(v.lastSeen) > 10*time.Minute {
			delete(rl.visitors, ip)
		}
	}
}

func (rl *IPRateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := extractClientIP(r)
		rl.mu.Lock()
		v, exists := rl.visitors[ip]
		if !exists {
			if len(rl.visitors) >= maxIPRateLimitVisitors {
				rl.evictExpiredLocked()
				if len(rl.visitors) >= maxIPRateLimitVisitors {
					var oldestIP string
					var oldestSeen time.Time
					for k, item := range rl.visitors {
						if oldestIP == "" || item.lastSeen.Before(oldestSeen) {
							oldestIP = k
							oldestSeen = item.lastSeen
						}
					}
					if oldestIP != "" {
						delete(rl.visitors, oldestIP)
					}
				}
			}
			v = &visitorLimiter{limiter: rate.NewLimiter(rl.rate, rl.burst)}
			rl.visitors[ip] = v
		}
		v.lastSeen = time.Now()
		allowed := v.limiter.Allow()
		rl.mu.Unlock()

		if !allowed {
			writeJSONError(w, http.StatusTooManyRequests, "RATE_LIMITED", "Terlalu banyak permintaan. Silakan tunggu sebentar.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func extractClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		return strings.TrimSpace(parts[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func writeJSONError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}
