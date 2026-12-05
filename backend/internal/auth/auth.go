// Package auth memverifikasi access token Supabase Auth (ES256/RS256 via JWKS, atau HS256 lama).
package auth

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// Claims adalah identitas hasil verifikasi. Raw dipakai ulang sebagai
// request.jwt.claims di Postgres agar auth.uid() dan RLS bekerja seperti PostgREST.
type Claims struct {
	Sub   string
	Email string
	Role  string
	Raw   []byte
}

var ErrUnauthorized = errors.New("token tidak valid")

type Verifier struct {
	issuer  string
	jwksURL string
	secret  []byte
	client  *http.Client

	mu          sync.RWMutex
	keys        map[string]crypto.PublicKey
	fetchedAt   time.Time
	lastAttempt time.Time
}

func NewVerifier(supabaseURL, hsSecret string) *Verifier {
	base := strings.TrimRight(supabaseURL, "/")
	return &Verifier{
		issuer:  base + "/auth/v1",
		jwksURL: base + "/auth/v1/.well-known/jwks.json",
		secret:  []byte(hsSecret),
		client:  &http.Client{Timeout: 5 * time.Second},
		keys:    map[string]crypto.PublicKey{},
	}
}

func (v *Verifier) Verify(ctx context.Context, raw string) (*Claims, error) {
	parser := jwt.NewParser(
		jwt.WithValidMethods([]string{"ES256", "RS256", "HS256"}),
		jwt.WithIssuer(v.issuer),
		jwt.WithAudience("authenticated"),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(10*time.Second),
	)
	mc := jwt.MapClaims{}
	_, err := parser.ParseWithClaims(raw, mc, func(t *jwt.Token) (any, error) {
		if t.Method.Alg() == "HS256" {
			if len(v.secret) == 0 {
				return nil, errors.New("HS256 tidak dikonfigurasi")
			}
			return v.secret, nil
		}
		kid, _ := t.Header["kid"].(string)
		return v.key(ctx, kid)
	})
	if err != nil {
		return nil, ErrUnauthorized
	}
	sub, _ := mc["sub"].(string)
	role, _ := mc["role"].(string)
	if sub == "" || role != "authenticated" {
		return nil, ErrUnauthorized
	}
	email, _ := mc["email"].(string)
	b, err := json.Marshal(mc)
	if err != nil {
		return nil, ErrUnauthorized
	}
	return &Claims{Sub: sub, Email: email, Role: role, Raw: b}, nil
}

func (v *Verifier) key(ctx context.Context, kid string) (crypto.PublicKey, error) {
	v.mu.RLock()
	k, ok := v.keys[kid]
	stale := time.Since(v.fetchedAt) > 10*time.Minute
	v.mu.RUnlock()
	if ok && !stale {
		return k, nil
	}
	if err := v.refresh(ctx); err != nil && !ok {
		return nil, err
	}
	v.mu.RLock()
	defer v.mu.RUnlock()
	if k, ok := v.keys[kid]; ok {
		return k, nil
	}
	return nil, errors.New("kid tidak dikenal")
}

func (v *Verifier) refresh(ctx context.Context) error {
	v.mu.Lock()
	if time.Since(v.lastAttempt) < 30*time.Second {
		v.mu.Unlock()
		return errors.New("refresh JWKS ditahan sementara")
	}
	v.lastAttempt = time.Now()
	v.mu.Unlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("JWKS status %d", resp.StatusCode)
	}
	var set struct {
		Keys []jwk `json:"keys"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&set); err != nil {
		return err
	}
	keys := map[string]crypto.PublicKey{}
	for _, k := range set.Keys {
		pk, err := k.public()
		if err != nil {
			continue
		}
		keys[k.Kid] = pk
	}
	if len(keys) == 0 {
		return errors.New("JWKS kosong")
	}
	v.mu.Lock()
	v.keys = keys
	v.fetchedAt = time.Now()
	v.mu.Unlock()
	return nil
}

type jwk struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Crv string `json:"crv"`
	X   string `json:"x"`
	Y   string `json:"y"`
	N   string `json:"n"`
	E   string `json:"e"`
}

func (k jwk) public() (crypto.PublicKey, error) {
	dec := base64.RawURLEncoding.DecodeString
	switch k.Kty {
	case "EC":
		if k.Crv != "P-256" {
			return nil, fmt.Errorf("kurva %q tidak didukung", k.Crv)
		}
		xb, err := dec(k.X)
		if err != nil {
			return nil, err
		}
		yb, err := dec(k.Y)
		if err != nil {
			return nil, err
		}
		return &ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(xb), Y: new(big.Int).SetBytes(yb)}, nil
	case "RSA":
		nb, err := dec(k.N)
		if err != nil {
			return nil, err
		}
		eb, err := dec(k.E)
		if err != nil {
			return nil, err
		}
		e := new(big.Int).SetBytes(eb)
		return &rsa.PublicKey{N: new(big.Int).SetBytes(nb), E: int(e.Int64())}, nil
	}
	return nil, errors.New("kty tidak didukung")
}
