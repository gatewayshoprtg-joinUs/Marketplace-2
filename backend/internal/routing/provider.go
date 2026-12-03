package routing

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"pasarlokal-api/internal/config"
	"pasarlokal-api/internal/models"
)

var ErrRoutingNotConfigured = errors.New("layanan perhitungan jarak rute belum dikonfigurasi")
var ErrRoutingFailed = errors.New("layanan perhitungan jarak rute gagal merespons")

const (
	routeCacheTTL        = 15 * time.Minute
	routeCacheMaxEntries = 20000
)

type Coordinates struct {
	Latitude  float64
	Longitude float64
}

type RouteResult struct {
	DistanceKm      float64
	DurationMinutes float64
	ProviderName    string
}

// RouteDistanceProvider adalah adapter interface agar penyedia rute jalan dapat diganti tanpa mengubah logika pesanan.
type RouteDistanceProvider interface {
	Name() string
	IsConfigured() bool
	CalculateRoute(ctx context.Context, origin, dest Coordinates) (RouteResult, error)
}

type routeCacheEntry struct {
	result    RouteResult
	expiresAt time.Time
}

type CachedRouteProvider struct {
	inner   RouteDistanceProvider
	mu      sync.RWMutex
	entries map[string]routeCacheEntry
}

func NewCachedRouteProvider(inner RouteDistanceProvider) *CachedRouteProvider {
	return &CachedRouteProvider{
		inner:   inner,
		entries: make(map[string]routeCacheEntry),
	}
}

func (c *CachedRouteProvider) Name() string       { return c.inner.Name() }
func (c *CachedRouteProvider) IsConfigured() bool { return c.inner.IsConfigured() }
func (c *CachedRouteProvider) CalculateRoute(ctx context.Context, origin, dest Coordinates) (RouteResult, error) {
	// Pembulatan 4 desimal (~11m) menjaga hit-rate tinggi untuk koordinat area yang sama tanpa mengurangi akurasi tarif per km.
	key := fmt.Sprintf("%.4f,%.4f->%.4f,%.4f", origin.Latitude, origin.Longitude, dest.Latitude, dest.Longitude)
	now := time.Now()

	c.mu.RLock()
	if item, ok := c.entries[key]; ok && now.Before(item.expiresAt) {
		c.mu.RUnlock()
		return item.result, nil
	}
	c.mu.RUnlock()

	res, err := c.inner.CalculateRoute(ctx, origin, dest)
	if err != nil {
		return RouteResult{}, err
	}

	c.mu.Lock()
	if len(c.entries) >= routeCacheMaxEntries {
		for k, v := range c.entries {
			if now.After(v.expiresAt) {
				delete(c.entries, k)
			}
		}
		if len(c.entries) >= routeCacheMaxEntries {
			clear(c.entries)
		}
	}
	c.entries[key] = routeCacheEntry{
		result:    res,
		expiresAt: now.Add(routeCacheTTL),
	}
	c.mu.Unlock()
	return res, nil
}

func NewProviderFromConfig(cfg *config.Config) RouteDistanceProvider {
	transport := &http.Transport{
		MaxIdleConns:        200,
		MaxIdleConnsPerHost: 100,
		IdleConnTimeout:     90 * time.Second,
		TLSHandshakeTimeout: 5 * time.Second,
	}
	client := &http.Client{
		Timeout:   8 * time.Second,
		Transport: transport,
	}
	switch cfg.RoutingProvider {
	case "osrm":
		if cfg.RoutingBaseURL == "" {
			return &UnconfiguredProvider{reason: "ROUTING_BASE_URL untuk OSRM belum diisi"}
		}
		return NewCachedRouteProvider(&OSRMProvider{baseURL: cfg.RoutingBaseURL, client: client})
	case "openrouteservice":
		if cfg.RoutingAPIKey == "" {
			return &UnconfiguredProvider{reason: "ROUTING_API_KEY untuk OpenRouteService belum diisi"}
		}
		base := cfg.RoutingBaseURL
		if base == "" {
			base = "https://api.openrouteservice.org"
		}
		return NewCachedRouteProvider(&OpenRouteServiceProvider{baseURL: base, apiKey: cfg.RoutingAPIKey, client: client})
	case "google_routes":
		if cfg.RoutingAPIKey == "" {
			return &UnconfiguredProvider{reason: "ROUTING_API_KEY untuk Google Routes API belum diisi"}
		}
		return NewCachedRouteProvider(&GoogleRoutesProvider{apiKey: cfg.RoutingAPIKey, client: client})
	default:
		return &UnconfiguredProvider{reason: "ROUTING_PROVIDER belum dikonfigurasi"}
	}
}

type UnconfiguredProvider struct {
	reason string
}

func (u *UnconfiguredProvider) Name() string       { return "unconfigured" }
func (u *UnconfiguredProvider) IsConfigured() bool { return false }
func (u *UnconfiguredProvider) CalculateRoute(_ context.Context, _, _ Coordinates) (RouteResult, error) {
	return RouteResult{}, fmt.Errorf("%w: %s", ErrRoutingNotConfigured, u.reason)
}

// OSRMProvider menghitung jarak rute jalan menggunakan OSRM Driving Route API.
type OSRMProvider struct {
	baseURL string
	client  *http.Client
}

func (o *OSRMProvider) Name() string       { return "osrm" }
func (o *OSRMProvider) IsConfigured() bool { return o.baseURL != "" }
func (o *OSRMProvider) CalculateRoute(ctx context.Context, origin, dest Coordinates) (RouteResult, error) {
	url := fmt.Sprintf("%s/route/v1/driving/%.6f,%.6f;%.6f,%.6f?overview=false",
		o.baseURL, origin.Longitude, origin.Latitude, dest.Longitude, dest.Latitude)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return RouteResult{}, fmt.Errorf("%w: %v", ErrRoutingFailed, err)
	}
	resp, err := o.client.Do(req)
	if err != nil {
		return RouteResult{}, fmt.Errorf("%w: %v", ErrRoutingFailed, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return RouteResult{}, fmt.Errorf("%w: status HTTP %d", ErrRoutingFailed, resp.StatusCode)
	}

	var payload struct {
		Code   string `json:"code"`
		Routes []struct {
			Distance float64 `json:"distance"` // meter
			Duration float64 `json:"duration"` // detik
		} `json:"routes"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return RouteResult{}, fmt.Errorf("%w: format respons tidak valid", ErrRoutingFailed)
	}
	if payload.Code != "Ok" || len(payload.Routes) == 0 {
		return RouteResult{}, fmt.Errorf("%w: rute jalan tidak ditemukan", ErrRoutingFailed)
	}
	return RouteResult{
		DistanceKm:      payload.Routes[0].Distance / 1000.0,
		DurationMinutes: payload.Routes[0].Duration / 60.0,
		ProviderName:    o.Name(),
	}, nil
}

// OpenRouteServiceProvider menghitung jarak rute jalan menggunakan OpenRouteService Directions API.
type OpenRouteServiceProvider struct {
	baseURL string
	apiKey  string
	client  *http.Client
}

func (p *OpenRouteServiceProvider) Name() string       { return "openrouteservice" }
func (p *OpenRouteServiceProvider) IsConfigured() bool { return p.apiKey != "" }
func (p *OpenRouteServiceProvider) CalculateRoute(ctx context.Context, origin, dest Coordinates) (RouteResult, error) {
	bodyBytes, _ := json.Marshal(map[string]any{
		"coordinates": [][]float64{
			{origin.Longitude, origin.Latitude},
			{dest.Longitude, dest.Latitude},
		},
	})
	url := fmt.Sprintf("%s/v2/directions/driving-car", p.baseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(bodyBytes))
	if err != nil {
		return RouteResult{}, fmt.Errorf("%w: %v", ErrRoutingFailed, err)
	}
	req.Header.Set("Authorization", p.apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := p.client.Do(req)
	if err != nil {
		return RouteResult{}, fmt.Errorf("%w: %v", ErrRoutingFailed, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return RouteResult{}, fmt.Errorf("%w: status HTTP %d", ErrRoutingFailed, resp.StatusCode)
	}

	var payload struct {
		Routes []struct {
			Summary struct {
				Distance float64 `json:"distance"` // meter
				Duration float64 `json:"duration"` // detik
			} `json:"summary"`
		} `json:"routes"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || len(payload.Routes) == 0 {
		return RouteResult{}, fmt.Errorf("%w: rute tidak ditemukan", ErrRoutingFailed)
	}
	return RouteResult{
		DistanceKm:      payload.Routes[0].Summary.Distance / 1000.0,
		DurationMinutes: payload.Routes[0].Summary.Duration / 60.0,
		ProviderName:    p.Name(),
	}, nil
}

// GoogleRoutesProvider menghitung jarak rute jalan menggunakan Google Maps Routes API (server-side key).
type GoogleRoutesProvider struct {
	apiKey string
	client *http.Client
}

func (g *GoogleRoutesProvider) Name() string       { return "google_routes" }
func (g *GoogleRoutesProvider) IsConfigured() bool { return g.apiKey != "" }
func (g *GoogleRoutesProvider) CalculateRoute(ctx context.Context, origin, dest Coordinates) (RouteResult, error) {
	reqBody, _ := json.Marshal(map[string]any{
		"origin": map[string]any{
			"location": map[string]any{
				"latLng": map[string]float64{"latitude": origin.Latitude, "longitude": origin.Longitude},
			},
		},
		"destination": map[string]any{
			"location": map[string]any{
				"latLng": map[string]float64{"latitude": dest.Latitude, "longitude": dest.Longitude},
			},
		},
		"travelMode": "DRIVE",
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://routes.googleapis.com/directions/v2:computeRoutes", bytes.NewReader(reqBody))
	if err != nil {
		return RouteResult{}, fmt.Errorf("%w: %v", ErrRoutingFailed, err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Goog-Api-Key", g.apiKey)
	req.Header.Set("X-Goog-FieldMask", "routes.distanceMeters,routes.duration")

	resp, err := g.client.Do(req)
	if err != nil {
		return RouteResult{}, fmt.Errorf("%w: %v", ErrRoutingFailed, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return RouteResult{}, fmt.Errorf("%w: status HTTP %d", ErrRoutingFailed, resp.StatusCode)
	}

	var payload struct {
		Routes []struct {
			DistanceMeters int    `json:"distanceMeters"`
			Duration       string `json:"duration"` // mis. "123s"
		} `json:"routes"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || len(payload.Routes) == 0 {
		return RouteResult{}, fmt.Errorf("%w: rute tidak ditemukan", ErrRoutingFailed)
	}
	durSec, _ := strconv.ParseFloat(strings.TrimSuffix(payload.Routes[0].Duration, "s"), 64)
	return RouteResult{
		DistanceKm:      float64(payload.Routes[0].DistanceMeters) / 1000.0,
		DurationMinutes: durSec / 60.0,
		ProviderName:    g.Name(),
	}, nil
}

// CalculateShippingQuote menghitung ongkir berdasarkan jarak rute jalan atau menandai perlu konfirmasi admin jika rute belum siap.
func CalculateShippingQuote(
	ctx context.Context,
	provider RouteDistanceProvider,
	settings models.StoreSettings,
	subtotalIDR int64,
	destLat, destLng float64,
) models.CheckoutQuoteResponse {
	// Jika koordinat toko belum diatur atau provider rute belum dikonfigurasi, JANGAN mengarang jarak atau ongkir palsu.
	if settings.Latitude == nil || settings.Longitude == nil || !provider.IsConfigured() {
		provisional := settings.ProvisionalShippingIDR
		return models.CheckoutQuoteResponse{
			SubtotalIDR:        subtotalIDR,
			RouteDistanceKm:    nil,
			BilledDistanceKm:   nil,
			ShippingFeeIDR:     provisional,
			TotalCODIDR:        subtotalIDR + provisional,
			ShippingStatus:     models.ShippingStatusPendingConfirmation,
			FormulaExplanation: "Layanan rute peta atau titik toko belum dikonfigurasi. Ongkir sementara menunggu penetapan admin.",
			Message:            "Ongkir perlu dikonfirmasi admin sebelum pesanan diteruskan. Anda akan melihat total final setelah admin mengonfirmasi.",
			OutOfRadius:        false,
			ServiceRadiusKm:    settings.ServiceRadiusKm,
		}
	}

	route, err := provider.CalculateRoute(
		ctx,
		Coordinates{Latitude: *settings.Latitude, Longitude: *settings.Longitude},
		Coordinates{Latitude: destLat, Longitude: destLng},
	)
	if err != nil {
		// Gagal menghubungi penyedia rute -> jangan tampilkan ongkir palsu.
		provisional := settings.ProvisionalShippingIDR
		return models.CheckoutQuoteResponse{
			SubtotalIDR:        subtotalIDR,
			RouteDistanceKm:    nil,
			BilledDistanceKm:   nil,
			ShippingFeeIDR:     provisional,
			TotalCODIDR:        subtotalIDR + provisional,
			ShippingStatus:     models.ShippingStatusPendingConfirmation,
			FormulaExplanation: "Perhitungan jarak rute sedang tidak tersedia. Ongkir sementara menunggu konfirmasi admin.",
			Message:            "Layanan rute jalan gagal diakses saat ini. Pesanan tetap dapat dibuat sebagai menunggu_konfirmasi dan ongkir akan dikonfirmasi admin.",
			OutOfRadius:        false,
			ServiceRadiusKm:    settings.ServiceRadiusKm,
		}
	}

	rawKm := math.Round(route.DistanceKm*100) / 100
	if rawKm > settings.ServiceRadiusKm {
		return models.CheckoutQuoteResponse{
			SubtotalIDR:        subtotalIDR,
			RouteDistanceKm:    &rawKm,
			BilledDistanceKm:   nil,
			ShippingFeeIDR:     0,
			TotalCODIDR:        subtotalIDR,
			ShippingStatus:     models.ShippingStatusCalculated,
			FormulaExplanation: fmt.Sprintf("Jarak rute %.2f km melebihi batas layanan %.1f km.", rawKm, settings.ServiceRadiusKm),
			Message:            fmt.Sprintf("Maaf, alamat Anda berjarak %.2f km dan berada di luar jangkauan layanan kami (maksimal %.1f km).", rawKm, settings.ServiceRadiusKm),
			OutOfRadius:        true,
			ServiceRadiusKm:    settings.ServiceRadiusKm,
		}
	}

	billedKm := rawKm
	roundingNote := "tanpa pembulatan"
	if settings.RoundUpKm {
		billedKm = math.Ceil(rawKm)
		if billedKm < 1 && rawKm > 0 {
			billedKm = 1
		}
		roundingNote = "dibulatkan ke atas per km"
	}

	distanceFee := int64(math.Round(billedKm * float64(settings.PerKmFeeIDR)))
	shippingFee := settings.BaseShippingFeeIDR + distanceFee

	formula := fmt.Sprintf("Tarif dasar Rp%d + (%.2f km × Rp%d/km, %s) = Rp%d",
		settings.BaseShippingFeeIDR, billedKm, settings.PerKmFeeIDR, roundingNote, shippingFee)

	return models.CheckoutQuoteResponse{
		SubtotalIDR:        subtotalIDR,
		RouteDistanceKm:    &rawKm,
		BilledDistanceKm:   &billedKm,
		ShippingFeeIDR:     shippingFee,
		TotalCODIDR:        subtotalIDR + shippingFee,
		ShippingStatus:     models.ShippingStatusCalculated,
		FormulaExplanation: formula,
		Message:            "Ongkir dihitung berdasarkan jarak rute jalan dari toko ke pin alamat Anda.",
		OutOfRadius:        false,
		ServiceRadiusKm:    settings.ServiceRadiusKm,
	}
}
