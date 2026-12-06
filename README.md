# DriveCam

Kamera web (tanpa build step) dengan filter ala iPhone Photographic Styles & Instagram, filter animasi + aksesori viral, efek foto, stempel GPS, photo booth, mode layar penuh, galeri lokal, dan simpan/posting ke **Google Drive**.

**Live demo:** https://fuadarben9-source.github.io/ProjekCamera/

```bash
npm start        # http://localhost:4173
npm run dev      # buka browser otomatis
```

Butuh Node.js 18+. Tidak ada dependency yang perlu di-install.

## Fitur

- **Kamera** — mode Foto (3:4), Kotak, Story (9:16), 16:9. Balik kamera depan/belakang, grid, timer 3/5/10 detik, pinch-to-zoom, flash/torch bila didukung.
- **Filter** — 6 iPhone Photographic Styles, 18 filter Instagram klasik, 6 look film. Pratinjau langsung di viewfinder dan hasil akhir dirender ke canvas.
- **Viral mode** — 10 filter animasi (sparkle, love, confetti, salju, bubbles, fireflies, neon, hujan, glitch, money rain) dan 14 aksesori (telinga kucing/kelinci/anjing, topi pesta/baseball/jerami, mahkota, halo, tanduk, mahkota bunga, topi wisuda, kacamata hitam/hati, kumis). Aksesori bisa **digeser langsung** di viewfinder; animasi + aksesori ikut tersimpan ke foto.
- **Efek** — vignette, grain, light leak, bloom, portrait bokeh, tilt-shift, plus bingkai putih/hitam/polaroid/filmstrip.
- **Layar penuh** — tombol di topbar (atau tombol keluar di pojok) membuat viewfinder mengisi seluruh layar; cocok untuk selfie dan merekam layar.
- **Stempel** — tanggal, nama tempat + koordinat GPS, watermark. Koordinat juga ditulis ke **EXIF** JPEG (bukan cuma stempel visual).
- **GPS** — `navigator.geolocation` + reverse geocoding OpenStreetMap Nominatim (di-cache, rate-limited).
- **Photo Booth** — 4 pose dengan hitungan 3 detik, layout strip 1×4 / grid 2×2, 4 tema.
- **Galeri** — foto disimpan dulu di IndexedDB (aman saat offline), lalu opsional/otomatis diunggah ke folder tujuan di Google Drive.
- **Feed** — foto Drive yang ditandai `posted` tampil sebagai kartu postingan; bisa like, bagikan link publik, dan hapus.
- **Preview** — unduh, upload, posting/lepas posting, ubah caption, buka di Drive, hapus.

## Upload otomatis ke Google Drive (tanpa OAuth Client ID)

DriveCam mengunggah foto lewat **Google Apps Script Web App**. Kamu hanya perlu men-deploy skrip sekali — tidak ada Client ID, OAuth consent screen, atau popup izin.

1. Buka [script.google.com](https://script.google.com/home/projects/create) → **New project**.
2. Hapus isi `Code.gs`, lalu tempel seluruh isi [`apps-script/Code.gs`](apps-script/Code.gs). Di aplikasi, buka **Pengaturan → Salin kode Apps Script** untuk menyalinnya otomatis.
3. Klik **Deploy → New deployment → Web app**.
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Klik **Deploy**, lalu buka DriveCam → **Pengaturan**. URL Web App bawaan sudah terisi otomatis; cukup klik **Simpan & tes**.
5. Pastikan folder tujuan `1pkgDHdepdneg7JKLPuUw23F71WbQGbyd` bisa diakses (**Editor**) oleh akun Google yang men-deploy skrip. Kalau tidak, kosongkan kolom folder agar skrip membuat folder `DriveCam` sendiri.
6. Selesai. **Perangkat lain tidak perlu mengisi URL apa pun** — URL bawaan ikut terpasang di aplikasi dan otomatis tersambung saat halaman dibuka.

Setelah tersambung, setiap foto yang dijepret otomatis dikirim ke folder tujuan. Skrip menyimpan caption, status `posted`, filter, dan koordinat GPS di file metadata `_drivecam-meta.json` di dalam folder tersebut.

> **Mengganti URL:** kalau kamu men-deploy Web App sendiri, tempel URL `/exec`-nya di **Pengaturan → URL Web App Apps Script** lalu klik **Simpan & tes**. Tombol **Putuskan** mematikan URL bawaan di perangkat itu saja.

> **Privasi:** `SHARE_PUBLIC = true` di `Code.gs` membuat setiap foto yang diunggah dan setiap postingan feed **publik lewat link** (read-only), bukan privat. Ini yang membuat thumbnail, feed, dan tombol Bagikan berfungsi. Kalau ada foto lama yang masih privat, buka **Pengaturan → Publikkan semua** untuk menjadikannya publik sekaligus.

> **Keamanan URL:** URL Web App `/exec` berlaku seperti kata sandi — siapa pun yang memilikinya bisa mengunggah ke folder tujuan. URL bawaan sengaja ditanam di aplikasi supaya semua perangkat langsung tersambung; jangan pakai folder yang berisi data sensitif. Skrip hanya mengizinkan baca/ubah/hapus untuk file yang berada di folder tujuan.

> **Setelah mengubah kode skrip:** Deploy → Manage deployments → Edit (ikon pensil) → **New version** → Deploy. URL tetap sama.

### OAuth Client ID (opsional)

Kalau kamu tidak memakai Apps Script dan ingin upload langsung dari browser, buka bagian **Lanjutan: OAuth Client ID** di Pengaturan. Mode ini memerlukan Google Cloud project, scope `https://www.googleapis.com/auth/drive`, dan origin aplikasi yang didaftarkan di *Authorized JavaScript origins* (`http://localhost:4173`, `https://fuadarben9-source.github.io`, atau origin tunnel HTTPS-mu).

### Folder tujuan

Secara default DriveCam mengunggah ke folder dengan ID `1pkgDHdepdneg7JKLPuUw23F71WbQGbyd` (link yang diberikan). Kamu bisa menggantinya di Pengaturan → **Folder tujuan Drive** dengan menempel link folder (mis. `https://drive.google.com/drive/folders/XXXX`) atau ID-nya.

Syarat mode Apps Script: folder harus bisa diakses (**Editor**) oleh akun Google yang men-deploy skrip. Syarat mode OAuth: folder harus dibagikan **Editor** ke akun Google yang dipakai di aplikasi.

> Jika kolom folder tujuan dikosongkan, DriveCam / skrip otomatis membuat folder **`DriveCam`**.

> Jika muncul error “Google Drive API belum diaktifkan” pada mode OAuth, aktifkan Drive API di Google Cloud. Jika popup diblokir, izinkan popup untuk `localhost:4173`.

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

Buka URL **HTTPS** hasil tunnel di HP. Mode Apps Script tidak perlu mendaftarkan origin apa pun; mode OAuth perlu menambahkan origin HTTPS itu ke Authorized JavaScript origins Google Cloud. GPS juga butuh HTTPS di iOS.

## Cara kerja penyimpanan

1. Foto dirender ke canvas → JPEG.
2. EXIF GPS/tanggal disisipkan ke file (jika diaktifkan).
3. Blob + thumbnail disimpan ke IndexedDB.
4. Jika Drive terhubung dan **Upload otomatis** aktif, file dikirim ke folder tujuan (default `1pkgDHdepdneg7JKLPuUw23F71WbQGbyd`).
   - **Mode Apps Script** — browser mengirim base64 ke Web App; skrip yang menulis file + metadata (`takenAt`, `place`, `coords`, `filter`, `posted`) ke Drive.
   - **Mode OAuth** — browser memakai Drive REST v3 dengan `appProperties`.
5. **Posting ke Feed** menandai `posted=true`, mengisi deskripsi, dan menambahkan izin publik `anyone reader` supaya link Drive bisa dibagikan.
6. Feed menggabungkan postingan lokal + file Drive ber-`posted=true` (tanpa duplikat).

Caption di preview disimpan lokal dan ke deskripsi file Drive (debounce ±0,5 detik).

## Struktur

```
index.html            markup + ikon SVG
styles.css            UI gelap mobile-first
server.js             static server (port 4173)
apps-script/Code.gs   Web App Google Apps Script (upload ke Drive)
js/app.js             state, kamera, capture, galeri, feed, booth, settings
js/drive.js           Apps Script Web App + OAuth GIS / REST Drive v3
js/render.js          pipeline canvas: filter, efek, bingkai, stempel, booth
js/exif.js            penulis EXIF GPS (APP1/TIFF)
js/geolocation.js     watchPosition + reverse geocode
js/filters.js         preset filter/efek/bingkai
js/viral.js           filter animasi + aksesori viral (canvas)
js/storage.js         IndexedDB + fallback memori
js/settings.js        preferensi localStorage
js/ui.js              helper DOM, toast, sheet, dialog
```

## Tips & troubleshooting

- **Kamera hitam / error** — pastikan tidak ada aplikasi lain yang memakai kamera, izinkan kamera di address bar, lalu tekan **Coba lagi**.
- **GPS tidak muncul** — izinkan lokasi; reverse geocoding butuh internet. Stempel tetap memakai koordinat walau nama tempat gagal diambil.
- **Upload Apps Script gagal** — cek tiga hal: (1) deployment memakai **Execute as: Me** dan **Who has access: Anyone**, (2) URL berakhiran `/exec`, (3) setelah mengubah kode, buat **versi deployment baru**. Buka **Executions** di Apps Script untuk melihat error detail.
- **“Folder Drive tujuan tidak ditemukan”** — pastikan folder tujuan dibagikan **Editor** ke akun Google yang men-deploy Apps Script, atau kosongkan kolom folder agar skrip membuat folder `DriveCam`.
- **Foto tidak muncul di feed/galeri Drive** — tekan **Muat ulang**. Thumbnail memakai link publik; jika `SHARE_PUBLIC = false`, gambar dimuat lewat proxy Apps Script (lebih lambat).
- **Ingin mulai bersih** — Pengaturan → Data lokal → **Hapus**. File yang sudah di Drive tidak terhapus.
- **Filter tidak terlihat di hasil** — `ctx.filter` didukung Chrome/Edge/Safari modern. Browser lama hanya mendapat tint.
