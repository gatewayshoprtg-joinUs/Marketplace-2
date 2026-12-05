package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"

	"pasarlokal/backend/internal/auth"
)

const addressCols = `id,user_id,recipient_name,phone,province,regency,city,district,postal_code,street_address,address_detail,latitude,longitude,created_at`

func loadMe(ctx context.Context, tx pgx.Tx, c *auth.Claims) (any, error) {
	var id, fullName, phone, email, created, updated string
	var isAdmin bool
	err := tx.QueryRow(ctx, `select p.id::text, coalesce(p.full_name,''), coalesce(p.phone,''), coalesce(p.email,''),
			public.is_admin(), p.created_at::text, p.updated_at::text
		from public.profiles p where p.id = auth.uid()`).Scan(&id, &fullName, &phone, &email, &isAdmin, &created, &updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, &apiError{http.StatusNotFound, "Profil akun belum siap di server. Tunggu sebentar lalu muat ulang halaman."}
	}
	if err != nil {
		return nil, err
	}
	if email == "" {
		email = c.Email
	}
	role := "buyer"
	if isAdmin { // sumber kebenaran: public.is_admin(), bukan env/klaim klien
		role = "admin"
	}
	return map[string]any{
		"id": id, "email": email, "full_name": fullName, "phone": phone,
		"role": role, "created_at": created, "updated_at": updated,
	}, nil
}

func (s *Server) getMe(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return loadMe(ctx, tx, c)
	})
}

func (s *Server) patchMe(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in struct {
		FullName string `json:"full_name"`
		Phone    string `json:"phone"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	name, phone := str(in.FullName, 100), str(in.Phone, 20)
	if phone != "" && !phoneRe.MatchString(phone) {
		return bad("Nomor telepon tidak valid.")
	}
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		// Hanya full_name & phone (hak kolom di DB juga dibatasi); role tidak pernah disentuh.
		tag, err := tx.Exec(ctx, `update public.profiles set full_name = $1, phone = $2 where id = auth.uid()`, name, phone)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, &apiError{http.StatusNotFound, "Profil tidak ditemukan."}
		}
		return loadMe(ctx, tx, c)
	})
}

// ---------- alamat ----------

type addressIn struct {
	RecipientName string   `json:"recipient_name"`
	Phone         string   `json:"phone"`
	Province      string   `json:"province"`
	City          string   `json:"city"`
	Regency       string   `json:"regency"`
	District      string   `json:"district"`
	PostalCode    string   `json:"postal_code"`
	AddressDetail string   `json:"address_detail"`
	StreetAddress string   `json:"street_address"`
	Latitude      *float64 `json:"latitude"`
	Longitude     *float64 `json:"longitude"`
}

type addressRow struct {
	Name, Phone, Province, City, District, Postal, Detail string
	Lat, Lon                                              *float64
}

func normalizeAddress(in addressIn) (*addressRow, error) {
	city := str(in.City, 100)
	if city == "" {
		city = str(in.Regency, 100)
	}
	detail := str(in.AddressDetail, 300)
	if detail == "" {
		detail = str(in.StreetAddress, 300)
	}
	a := &addressRow{
		Name: str(in.RecipientName, 100), Phone: str(in.Phone, 20), Province: str(in.Province, 100),
		City: city, District: str(in.District, 100), Postal: str(in.PostalCode, 10), Detail: detail,
	}
	if a.Name == "" || a.Phone == "" || a.Province == "" || a.City == "" || a.Detail == "" {
		return nil, bad("Lengkapi nama penerima, telepon, provinsi, kota/kabupaten, dan alamat lengkap.")
	}
	if !phoneRe.MatchString(a.Phone) {
		return nil, bad("Nomor telepon tidak valid.")
	}
	if (in.Latitude == nil) != (in.Longitude == nil) {
		return nil, bad("Koordinat harus berisi latitude dan longitude.")
	}
	if in.Latitude != nil {
		if *in.Latitude < -90 || *in.Latitude > 90 || *in.Longitude < -180 || *in.Longitude > 180 {
			return nil, bad("Koordinat di luar jangkauan.")
		}
		a.Lat, a.Lon = in.Latitude, in.Longitude
	}
	return a, nil
}

func (s *Server) listAddresses(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return many(ctx, tx, `select `+addressCols+` from public.addresses where user_id = auth.uid() order by created_at desc limit 30`, "t.created_at desc")
	})
}

func (s *Server) createAddress(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	var in addressIn
	if err := decode(r, &in); err != nil {
		return err
	}
	a, err := normalizeAddress(in)
	if err != nil {
		return err
	}
	return s.run(w, r, c, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (any, error) {
		n, err := count(ctx, tx, "public.addresses where user_id = auth.uid()")
		if err != nil {
			return nil, err
		}
		if n >= 30 {
			return nil, bad("Maksimal 30 alamat tersimpan.")
		}
		return one(ctx, tx, `insert into public.addresses
			(user_id, recipient_name, phone, province, city, regency, district, postal_code, address_detail, street_address, latitude, longitude)
			values (auth.uid(), $1, $2, $3, $4, $4, $5, $6, $7, $7, $8::float8, $9::float8)
			returning `+addressCols,
			a.Name, a.Phone, a.Province, a.City, a.District, a.Postal, a.Detail, a.Lat, a.Lon)
	})
}

func (s *Server) updateAddress(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in addressIn
	if err := decode(r, &in); err != nil {
		return err
	}
	a, err := normalizeAddress(in)
	if err != nil {
		return err
	}
	return s.run(w, r, c, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (any, error) {
		return one(ctx, tx, `update public.addresses set recipient_name = $2, phone = $3, province = $4,
			city = $5, regency = $5, district = $6, postal_code = $7, address_detail = $8, street_address = $8,
			latitude = $9::float8, longitude = $10::float8
			where id = $1::uuid and user_id = auth.uid() returning `+addressCols,
			id, a.Name, a.Phone, a.Province, a.City, a.District, a.Postal, a.Detail, a.Lat, a.Lon)
	})
}

func (s *Server) deleteAddress(w http.ResponseWriter, r *http.Request, c *auth.Claims) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	return s.run(w, r, c, http.StatusNoContent, func(ctx context.Context, tx pgx.Tx) (any, error) {
		tag, err := tx.Exec(ctx, `delete from public.addresses where id = $1::uuid and user_id = auth.uid()`, id)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, pgx.ErrNoRows
		}
		return nil, nil
	})
}
