// Package routing menghitung jarak rute jalan di server (klien tidak dipercaya).
package routing

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

type Provider interface {
	DistanceKM(ctx context.Context, fromLat, fromLon, toLat, toLon float64) (float64, error)
}

// New mengembalikan (nil, nil) bila provider tidak dikonfigurasi.
func New(provider, baseURL, apiKey string) (Provider, error) {
	hc := &http.Client{Timeout: 5 * time.Second}
	switch provider {
	case "", "unconfigured":
		return nil, nil
	case "osrm":
		if baseURL == "" {
			return nil, errors.New("ROUTING_BASE_URL wajib untuk osrm")
		}
		return &osrm{base: baseURL, hc: hc}, nil
	case "openrouteservice":
		if apiKey == "" {
			return nil, errors.New("ROUTING_API_KEY wajib untuk openrouteservice")
		}
		if baseURL == "" {
			baseURL = "https://api.openrouteservice.org"
		}
		return &ors{base: baseURL, key: apiKey, hc: hc}, nil
	case "google_routes":
		if apiKey == "" {
			return nil, errors.New("ROUTING_API_KEY wajib untuk google_routes")
		}
		return &google{key: apiKey, hc: hc}, nil
	}
	return nil, fmt.Errorf("ROUTING_PROVIDER tidak dikenal: %s", provider)
}

func doJSON(ctx context.Context, hc *http.Client, method, url string, headers map[string]string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, rd)
	if err != nil {
		return err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := hc.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode/100 != 2 {
		return fmt.Errorf("routing: status %d", resp.StatusCode) // body sengaja tidak disertakan
	}
	return json.Unmarshal(data, out)
}

type osrm struct {
	base string
	hc   *http.Client
}

func (o *osrm) DistanceKM(ctx context.Context, fromLat, fromLon, toLat, toLon float64) (float64, error) {
	u := fmt.Sprintf("%s/route/v1/driving/%.6f,%.6f;%.6f,%.6f?overview=false", o.base, fromLon, fromLat, toLon, toLat)
	var out struct {
		Code   string `json:"code"`
		Routes []struct {
			Distance float64 `json:"distance"`
		} `json:"routes"`
	}
	if err := doJSON(ctx, o.hc, http.MethodGet, u, nil, nil, &out); err != nil {
		return 0, err
	}
	if out.Code != "Ok" || len(out.Routes) == 0 {
		return 0, errors.New("osrm: rute tidak ditemukan")
	}
	return out.Routes[0].Distance / 1000, nil
}

type ors struct {
	base, key string
	hc        *http.Client
}

func (o *ors) DistanceKM(ctx context.Context, fromLat, fromLon, toLat, toLon float64) (float64, error) {
	body := map[string]any{"coordinates": [][]float64{{fromLon, fromLat}, {toLon, toLat}}}
	var out struct {
		Routes []struct {
			Summary struct {
				Distance float64 `json:"distance"`
			} `json:"summary"`
		} `json:"routes"`
	}
	err := doJSON(ctx, o.hc, http.MethodPost, o.base+"/v2/directions/driving-car",
		map[string]string{"Authorization": o.key}, body, &out)
	if err != nil {
		return 0, err
	}
	if len(out.Routes) == 0 {
		return 0, errors.New("openrouteservice: rute tidak ditemukan")
	}
	return out.Routes[0].Summary.Distance / 1000, nil
}

type google struct {
	key string
	hc  *http.Client
}

func (g *google) DistanceKM(ctx context.Context, fromLat, fromLon, toLat, toLon float64) (float64, error) {
	pt := func(lat, lon float64) map[string]any {
		return map[string]any{"location": map[string]any{"latLng": map[string]float64{"latitude": lat, "longitude": lon}}}
	}
	body := map[string]any{"origin": pt(fromLat, fromLon), "destination": pt(toLat, toLon), "travelMode": "DRIVE"}
	var out struct {
		Routes []struct {
			DistanceMeters float64 `json:"distanceMeters"`
		} `json:"routes"`
	}
	err := doJSON(ctx, g.hc, http.MethodPost, "https://routes.googleapis.com/directions/v2:computeRoutes",
		map[string]string{"X-Goog-Api-Key": g.key, "X-Goog-FieldMask": "routes.distanceMeters"}, body, &out)
	if err != nil {
		return 0, err
	}
	if len(out.Routes) == 0 {
		return 0, errors.New("google routes: rute tidak ditemukan")
	}
	return out.Routes[0].DistanceMeters / 1000, nil
}
