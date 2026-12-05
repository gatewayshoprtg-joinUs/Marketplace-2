package api

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

var (
	uuidRe    = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	phoneRe   = regexp.MustCompile(`^[0-9+\-\s()]{6,20}$`)
	nonSlugRe = regexp.MustCompile(`[^a-z0-9]+`)
)

func isUUID(s string) bool { return uuidRe.MatchString(s) }

// one menjalankan statement (SELECT atau INSERT/UPDATE/DELETE ... RETURNING) dan
// mengembalikan baris pertama sebagai JSON. Nama kolom = bentuk baris PostgREST,
// sehingga mapper frontend yang ada tetap cocok.
func one(ctx context.Context, tx pgx.Tx, stmt string, args ...any) (json.RawMessage, error) {
	var out string
	q := "with t as (" + stmt + ") select to_jsonb(t)::text from t limit 1"
	if err := tx.QueryRow(ctx, q, args...).Scan(&out); err != nil {
		return nil, err
	}
	return json.RawMessage(out), nil
}

// many mengembalikan semua baris sebagai array JSON; order = ekspresi ORDER BY atas alias t.
func many(ctx context.Context, tx pgx.Tx, stmt, order string, args ...any) (json.RawMessage, error) {
	var out string
	q := "with t as (" + stmt + ") select coalesce(jsonb_agg(to_jsonb(t) order by " + order + "), '[]'::jsonb)::text from t"
	if err := tx.QueryRow(ctx, q, args...).Scan(&out); err != nil {
		return nil, err
	}
	return json.RawMessage(out), nil
}

func count(ctx context.Context, tx pgx.Tx, from string, args ...any) (int, error) {
	var n int
	err := tx.QueryRow(ctx, "select count(*)::int from "+from, args...).Scan(&n)
	return n, err
}

type pageResp struct {
	Items    json.RawMessage `json:"items"`
	Total    int             `json:"total"`
	HasMore  bool            `json:"hasMore"`
	Page     int             `json:"page"`
	PageSize int             `json:"pageSize"`
}

func paging(q url.Values, defSize int) (page, size int) {
	page, _ = strconv.Atoi(q.Get("page"))
	if page < 0 {
		page = 0
	}
	if page > 100000 {
		page = 100000
	}
	size, _ = strconv.Atoi(q.Get("page_size"))
	if size <= 0 {
		size = defSize
	}
	if size > 30 {
		size = 30
	}
	return
}

func trunc(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

func str(s string, max int) string { return trunc(strings.TrimSpace(s), max) }

// likeEscape meloloskan \ % _ agar input pencarian tidak menjadi wildcard (dipakai dengan ESCAPE '\').
func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(str(s, 100))
}

func clampInt(f float64, lo, hi int64) int64 {
	if math.IsNaN(f) {
		return lo
	}
	if f <= float64(lo) {
		return lo
	}
	if f >= float64(hi) {
		return hi
	}
	return int64(math.Round(f))
}

func slugify(s string) string {
	s = strings.Trim(nonSlugRe.ReplaceAllString(strings.ToLower(s), "-"), "-")
	if s == "" {
		return "item"
	}
	if len(s) > 80 {
		s = strings.Trim(s[:80], "-")
	}
	return s
}

func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}

func pathID(r interface{ PathValue(string) string }) (string, error) {
	id := r.PathValue("id")
	if !isUUID(id) {
		return "", bad("ID tidak valid.")
	}
	return id, nil
}

func jsonText(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return "null"
	}
	return string(b)
}
