# DriveCam

Kamera web (tanpa build step) dengan filter ala iPhone Photographic Styles & Instagram, efek foto, stempel GPS, photo booth, galeri lokal, dan simpan/posting ke **Google Drive**.

**Live demo:** https://fuadarben9-source.github.io/ProjekCamera/

```bash
npm start        # http://localhost:4173
npm run dev      # buka browser otomatis
```

Butuh Node.js 18+. Tidak ada dependency yang perlu di-install.

## Fitur

- **Kamera** — mode Foto (3:4), Kotak, Story (9:16), 16:9. Balik kamera depan/belakang, grid, timer 3/5/10 detik, pinch-to-zoom, flash/torch bila didukung.
- **Filter** — 6 iPhone Photographic Styles, 18 filter Instagram klasik, 6 look film. Pratinjau langsung di viewfinder dan hasil akhir dirender ke canvas.
- **Efek** — vignette, grain, light leak, bloom, portrait bokeh, tilt-shift, plus bingkai putih/hitam/polaroid/filmstrip.
- **Stempel** — tanggal, nama tempat + koordinat GPS, watermark. Koordinat juga ditulis ke **EXIF** JPEG (bukan cuma stempel visual).
- **GPS** — `navigator.geolocation` + reverse geocoding OpenStreetMap Nominatim (di-cache, rate-limited).
- **Photo Booth** — 4 pose dengan hitungan 3 detik, layout strip 1×4 / grid 2×2, 4 tema.
- **Galeri** — foto disimpan dulu di IndexedDB (aman saat offline), lalu opsional/otomatis diunggah ke folder `DriveCam` di Google Drive.
- **Feed** — foto Drive yang ditandai `posted` tampil sebagai kartu postingan; bisa like, bagikan link publik, dan hapus.
- **Preview** — unduh, upload, posting/lepas posting, ubah caption, buka di Drive, hapus.

## Menyiapkan Google Drive (sekali saja)

DriveCam memakai OAuth 2.0 Google Identity Services dengan scope minimal **`drive.file`**: aplikasi hanya bisa melihat file/folder yang ia buat sendiri.

1. Buka [Google Cloud Console](https://console.cloud.google.com/) → buat project.
2. Aktifkan [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
3. Isi **OAuth consent screen**:
   - User type: **External**
   - Tambahkan emailmu sebagai **Test user**
   - Scope: `.../auth/drive.file`
4. Buat **Credentials → OAuth client ID → Web application**.
5. Di **Authorized JavaScript origins**, tambahkan persis:
   - `http://localhost:4173` (untuk komputer)
   - `https://fuadarben9-source.github.io` (untuk versi GitHub Pages)
   - origin HTTPS tunnel-mu (untuk HP, lihat bawah)
6. Salin **Client ID** (`xxxxx.apps.googleusercontent.com`) ke DriveCam → Pengaturan → OAuth Client ID → **Simpan Client ID** → **Hubungkan**.

Saat pertama kali upload, DriveCam membuat folder **`DriveCam`** di root Google Drive-mu. Semua foto masuk ke folder itu.

> Jika muncul error “Google Drive API belum diaktifkan”, ulangi langkah 2. Jika popup diblokir, izinkan popup untuk `localhost:4173`.

## Membuka dari HP

Kamera browser hanya aktif di **secure context**. `http://localhost` aman, tetapi `http://192.168.x.x` tidak.

Pilihan termudah:

```bash
npx localtunnel --port 4173
# atau
cloudflared tunnel --url http://localhost:4173
# atau
ngrok http 4173
```

Buka URL **HTTPS** hasil tunnel di HP, lalu tambahkan origin HTTPS itu ke Authorized JavaScript origins Google Cloud. GPS juga butuh HTTPS di iOS.

## Cara kerja penyimpanan

1. Foto dirender ke canvas → JPEG.
2. EXIF GPS/tanggal disisipkan ke file (jika diaktifkan).
3. Blob + thumbnail disimpan ke IndexedDB.
4. Jika Drive terhubung dan **Upload otomatis** aktif, file diunggah ke folder DriveCam dengan `appProperties` (`takenAt`, `place`, `coords`, `filter`, `posted`).
5. **Posting ke Feed** menandai `posted=true`, mengisi deskripsi, dan menambahkan izin publik `anyone reader` supaya link Drive bisa dibagikan.
6. Feed menggabungkan postingan lokal + file Drive ber-`posted=true` (tanpa duplikat).

Caption di preview disimpan lokal dan ke deskripsi file Drive (debounce ±0,5 detik).

## Struktur

```
index.html            markup + ikon SVG
styles.css            UI gelap mobile-first
server.js             static server (port 4173)
js/app.js             state, kamera, capture, galeri, feed, booth, settings
js/drive.js           OAuth GIS + REST Drive v3
js/render.js          pipeline canvas: filter, efek, bingkai, stempel, booth
js/exif.js            penulis EXIF GPS (APP1/TIFF)
js/geolocation.js     watchPosition + reverse geocode
js/filters.js         preset filter/efek/bingkai
js/storage.js         IndexedDB + fallback memori
js/settings.js        preferensi localStorage
js/ui.js              helper DOM, toast, sheet, dialog
```

## Tips & troubleshooting

- **Kamera hitam / error** — pastikan tidak ada aplikasi lain yang memakai kamera, izinkan kamera di address bar, lalu tekan **Coba lagi**.
- **GPS tidak muncul** — izinkan lokasi; reverse geocoding butuh internet. Stempel tetap memakai koordinat walau nama tempat gagal diambil.
- **Foto tidak masuk Drive** — cek status pill Drive di kanan atas, Client ID, dan apakah Drive API sudah aktif.
- **Ingin mulai bersih** — Pengaturan → Data lokal → **Hapus**. File yang sudah di Drive tidak terhapus.
- **Filter tidak terlihat di hasil** — `ctx.filter` didukung Chrome/Edge/Safari modern. Browser lama hanya mendapat tint.
