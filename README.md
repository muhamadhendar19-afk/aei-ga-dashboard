# DASHBOARD GENERAL AFFAIRS – AMANI EMAS INDONESIA

Aplikasi web untuk mengelola, mengawasi, mencatat, mengajukan, mengendalikan, dan melaporkan seluruh aktivitas
General Affairs (GA) di Head Office dan seluruh cabang Amani Emas Indonesia (AEI).

Sistem ini **berdiri sendiri** dan terpisah dari Dashboard Retail Operations AEI: database, modul, dan kodenya terpisah.

| Komponen | Teknologi |
|---|---|
| Frontend | HTML, CSS, JavaScript (tanpa framework) |
| Backend | Google Apps Script (V8) |
| Database | Google Sheets – `AEI_DATABASE_GENERAL_AFFAIRS` |
| Penyimpanan file | Google Drive (folder privat `AEI_GA_FILES`) |
| Grafik | Chart.js 4 |
| Ekspor | SheetJS (Excel) & jsPDF + AutoTable (PDF dengan kop logo resmi) |
| Deployment | Google Apps Script Web App |

## Dokumentasi

| Dokumen | Isi |
|---|---|
| README ini | Instalasi, deploy, konfigurasi, role, keamanan |
| [docs/SUMBER_DATA.md](docs/SUMBER_DATA.md) | **Cara menambahkan spreadsheet baru** (link spreadsheet di master database) dan mengatasi gagal sinkron |
| [docs/STRUKTUR_DATABASE.md](docs/STRUKTUR_DATABASE.md) | Seluruh sheet dan kolom master database (dibuat otomatis dari kode) |
| [docs/PANDUAN_PENGGUNA.md](docs/PANDUAN_PENGGUNA.md) | Panduan penggunaan untuk COO, HR (HRGA), ADMIN, dan GA |
| [docs/PENGEMBANGAN.md](docs/PENGEMBANGAN.md) | Arsitektur modular dan cara menambah modul, kolom, atau aksi |
| [docs/PENGUJIAN.md](docs/PENGUJIAN.md) | Hasil pengujian, hal yang belum terverifikasi, dan fitur yang belum ada |

---

## 1. Struktur file

```
aei-ga-dashboard/
├── src/                      ← isi project Apps Script (rootDir clasp)
│   ├── appsscript.json       manifest (zona waktu Asia/Jakarta, V8, scope)
│   ├── Code.gs               konfigurasi, doGet(), router API tunggal api()
│   ├── Db.gs                 akses Google Sheets: mapping header, ID unik, LockService
│   ├── Schema.gs             struktur seluruh sheet + setupDatabase()
│   ├── Auth.gs               login, hash PBKDF2, sesi, timeout, kunci akun, ganti password
│   ├── Permissions.gs        RBAC per role & modul + pengaturan sistem
│   ├── UserManagement.gs     buat akun, ubah role, reset password, status akun, aktivitas
│   ├── Modules.gs            mesin modul generik: validasi, CRUD, arsip, transisi status, lookup
│   ├── MasterData.gs         outlet, kategori aset/anggaran/biaya, Approval Matrix
│   ├── Request.gs            Permintaan GA
│   ├── AssetManagement.gs    aset, mutasi, penghapusan, riwayat perawatan
│   ├── Maintenance.gs        tiket maintenance, progress, keterlambatan
│   ├── Procurement.gs        pengadaan barang/jasa, perbandingan vendor, penerimaan
│   ├── BudgetManagement.gs   anggaran, realisasi otomatis, sisa, notifikasi batas
│   ├── Approval.gs           alur persetujuan berbasis Approval Matrix
│   ├── VendorManagement.gs   database & evaluasi vendor, riwayat transaksi/pekerjaan
│   ├── ExpenseTracking.gs    biaya operasional + kontrol terhadap anggaran
│   ├── DataSource.gs         link spreadsheet sumber, tes koneksi, sinkronisasi ke GA_SOURCE_DATA
│   ├── Documents.gs          upload/unduh foto & dokumen (Drive) dengan cek hak akses
│   ├── Notification.gs       notifikasi dashboard
│   ├── Dashboard.gs          KPI & data grafik Dashboard Overview
│   ├── Reporting.gs          laporan per modul/cabang/HO, bulanan/tahunan, monitoring
│   ├── AuditLog.gs           AUDIT_LOG, ERROR_LOG, SYNC_LOG
│   ├── Triggers.gs           tugas harian: maintenance terlambat, sinkron anggaran & sumber data, backup
│   ├── Index.html            kerangka halaman
│   ├── Login.html            halaman login & ganti password wajib
│   ├── Dashboard.html        sidebar + header + area konten
│   ├── Styles.html           desain (navy #00183F sesuai logo, gold, putih)
│   ├── Scripts.html          inti frontend (API, sesi, navigasi, notifikasi, ekspor)
│   ├── ScriptsViews.html     seluruh halaman/modul
│   └── Logo.html             logo resmi tersemat (dibuat dari assets/logo-ga.webp)
├── assets/logo-ga.webp       logo resmi General Affairs AEI (file asli)
├── tools/embed_logo.py       menyematkan ulang logo bila file logo diganti
├── tools/gen_schema_doc.js   membuat ulang docs/STRUKTUR_DATABASE.md dari kode
├── docs/                     dokumentasi (lihat tabel Dokumentasi)
└── tests/                    simulator Apps Script + uji backend & UI (tidak di-deploy)
```

> Apps Script Web App tidak dapat menyajikan file statis dari folder. Karena itu logo asli
> `assets/logo-ga.webp` disematkan **apa adanya** (tanpa dikompres/diubah) ke `src/Logo.html`.
> Bila logo resmi diganti, timpa `assets/logo-ga.webp` lalu jalankan `python3 tools/embed_logo.py`.

---

## 2. Setup & deployment (langkah demi langkah)

### A. Siapkan database
Spreadsheet master database GA sudah dikonfigurasi di `src/Code.gs`:

```js
SPREADSHEET_ID: '1frM45BkIUU8PXFXiGM3VNOvT_ob18GzkZ1E9Mcw20yM'
```

Saat `setupDatabase()` dijalankan, file tersebut akan diberi nama `AEI_DATABASE_GENERAL_AFFAIRS`
dan seluruh sheet dibuat otomatis. **Jangan membagikan akses edit spreadsheet ini** kepada pengguna dashboard;
pengguna cukup mengakses Web App. Hanya pemilik script/administrator yang perlu akses ke file.

### B. Buat project Apps Script
**Opsi 1 – lewat editor (tanpa instalasi):**
1. Buka <https://script.google.com> dengan akun Google pemilik spreadsheet → **New project**.
   Beri nama `Dashboard General Affairs AEI`.
2. Project Settings → centang **Show "appsscript.json" manifest file in editor**, lalu salin isi `src/appsscript.json`.
3. Buat file sesuai daftar di `src/` dengan nama yang sama (tanpa ekstensi di editor):
   - File **Script** (`+` → Script): semua file `.gs`.
   - File **HTML** (`+` → HTML): `Index`, `Login`, `Dashboard`, `Styles`, `Scripts`, `ScriptsViews`, `Logo`.
   Salin isi masing-masing file. (`Logo.html` berukuran ±78 KB karena berisi logo.)

**Opsi 2 – lewat clasp (disarankan):**
1. Buat project kosong dulu (spreadsheet → **Extensions → Apps Script**, atau <https://script.google.com> → **New project**),
   lalu salin **Script ID** dari **Project Settings**.
2. Aktifkan Apps Script API di <https://script.google.com/home/usersettings>.
3. Di folder repo ini:
```bash
npm install -g @google/clasp
```
```bash
clasp login
```
```bash
node -e "require('fs').writeFileSync('.clasp.json', JSON.stringify({scriptId: process.argv[1], rootDir: 'src'}))" SCRIPT_ID_ANDA
```
```bash
clasp push
```
Jawab **Yes** bila ditanya menimpa manifest. Jangan memakai `clasp create`: perintah itu dapat menimpa
`src/appsscript.json` dengan manifest bawaan (tanpa zona waktu, scope, dan pengaturan Web App).

### C. Inisialisasi database (sekali saja)
1. Di editor Apps Script, pilih fungsi **`setupDatabase`** → **Run**.
2. Berikan izin yang diminta (Sheets, Drive, trigger).
3. Buka **Execution log**. Catat baris:
   `AKUN GA PERTAMA -> username: ga.admin | password sementara: XXXXXXXX`
4. Yang dibuat otomatis:
   - 22 sheet (MASTER DATA, GENERAL AFFAIRS, SYSTEM) beserta header.
   - Folder Drive `AEI_GA_FILES` (dokumen) dan `AEI_GA_BACKUP` (backup).
   - Pengaturan default di `SYSTEM_SETTINGS`.
   - 3 aturan Approval Matrix awal (dapat diubah GA): BUDGET `FINANCE>HR>COO`, PROCUREMENT `HR>COO`, MAINTENANCE `HR`.
   - Trigger harian pukul 05.00 WIB (cek maintenance terlambat, sinkron anggaran, backup).

`setupDatabase()` aman dijalankan ulang: hanya menambah sheet/kolom yang belum ada, tidak menghapus data.
**Tidak ada data dummy** yang dibuat; seluruh data operasional diinput melalui aplikasi.

### D. Deploy Web App
1. **Deploy → New deployment → Web app**.
2. *Execute as*: **Me** (pemilik script). *Who has access*: **Anyone** (atau *Anyone within [domain]* bila memakai Google Workspace).
   Autentikasi & hak akses ditangani aplikasi sendiri di server, sehingga pengguna tidak perlu akun Google dan tidak pernah mengakses spreadsheet secara langsung.
3. Salin URL Web App dan bagikan kepada pengguna.
4. Setiap ada perubahan kode: **Deploy → Manage deployments → Edit → Version: New version**.
5. Di editor, jalankan fungsi **`refreshDaftarLink`** sekali agar URL Web App masuk ke sheet `DAFTAR_LINK`.

**Sheet `DAFTAR_LINK`** (tab pertama di spreadsheet) berisi link ke Web App, editor Apps Script,
folder Drive dokumen & backup, backup terbaru, dan setiap sheet database beserta jumlah barisnya.
Sheet ini dibuat ulang otomatis oleh `setupDatabase()`, job harian, atau `refreshDaftarLink()`;
jangan mengisinya manual karena akan tertimpa. Seluruh data dashboard tetap tersimpan di
spreadsheet master yang sama (satu sumber data, agar penguncian & ID transaksi konsisten).

### E. Login pertama
1. Buka URL Web App → login `ga.admin` dengan password sementara → wajib ganti password.
2. Isi **Master Data**: Outlet/Lokasi (HO & cabang), Kategori Aset, Kategori Anggaran, Kategori Biaya; tinjau Approval Matrix.
3. Buka **User & Account** → buat akun COO, HR, ADMIN, GA. Password sementara tampil sekali; pengguna wajib menggantinya saat login pertama.
4. Untuk petugas **Finance** (tahap FINANCE pada anggaran), buat akun (mis. role ADMIN) lalu beri izin tambahan **`approval.finance`**.
5. Daftarkan link spreadsheet lain di menu **Sumber Data** → **Tes Koneksi** → **Sinkronkan** (lihat [docs/SUMBER_DATA.md](docs/SUMBER_DATA.md)).

Lupa password akun GA terakhir? Jalankan dari editor: `resetGaPasswordFromEditor('ga.admin')` lalu lihat Execution log.

---

## 3. Konfigurasi

**Di kode (`src/Code.gs`, objek `CONFIG`)**: ubah lalu `clasp push` dan buat versi deploy baru.

| Kunci | Default | Fungsi |
|---|---|---|
| `SPREADSHEET_ID` | ID "Master Database GA" | Master database |
| `DATABASE_NAME` | `AEI_DATABASE_GENERAL_AFFAIRS` | Nama file yang dipasang `setupDatabase()` |
| `SESSION_TIMEOUT_MINUTES` | 30 | Logout otomatis bila tidak ada aktivitas |
| `SESSION_MAX_HOURS` | 12 | Batas maksimal satu sesi |
| `MAX_FAILED_LOGIN` | 5 | Akun terkunci setelah N kali gagal |
| `PASSWORD_MIN_LENGTH` | 8 | Panjang minimal password |
| `PBKDF2_ITERATIONS` | 5000 | Kekuatan hash password (hash lama tetap valid bila diubah) |
| `MAX_UPLOAD_MB` | 5 | Ukuran maksimal file unggahan |

**Di aplikasi (GA → User & Account → Pengaturan & Backup)**, tersimpan di sheet `SYSTEM_SETTINGS`:
`BUDGET_WARNING_PERCENT` (90), `ALLOW_OVER_BUDGET` (FALSE), `BACKUP_KEEP` (30), serta hak akses per role.
`DRIVE_FOLDER_ID` dan `BACKUP_FOLDER_ID` diisi otomatis oleh `setupDatabase()`.

**Spreadsheet sumber**: GA mendaftarkannya di menu **Sumber Data** (lihat [docs/SUMBER_DATA.md](docs/SUMBER_DATA.md)).
Tidak ada link yang perlu ditulis di kode.

## 4. Role & hak akses

| Hak | COO | HR | ADMIN | GA |
|---|:-:|:-:|:-:|:-:|
| Lihat seluruh modul GA & dashboard | ✔ | ✔ | ✔ | ✔ |
| Tambah / ubah / arsip data GA | – | – | – * | ✔ |
| Approve (sesuai tahap Approval Matrix) | ✔ | ✔ | – * | ✔ ** |
| Ekspor laporan | ✔ | ✔ | ✔ | ✔ |
| Audit Log & System Log | ✔ | – | – | ✔ |
| User & Account Management, matriks hak akses, backup | – | – | – | ✔ |
| Sumber Data: lihat & ekspor data sinkron | ✔ | ✔ | ✔ | ✔ |
| Sumber Data: tambah link, tes koneksi, sinkronkan | – | – | – * | ✔ |

\* hanya bila diberi izin tambahan eksplisit (per pengguna) atau matriks role diubah GA.
\** hanya bila GA tercantum sebagai tahap di Approval Matrix, dan **tidak pernah untuk pengajuannya sendiri**.

Semua hak diperiksa **di server** pada setiap permintaan (`Permissions.require`). Hak melihat tidak otomatis memberi hak mengubah.
Matriks per role dapat diatur di **User & Account → Hak Akses per Role** (GA selalu mempertahankan User Management agar sistem tidak terkunci).

## 5. Alur persetujuan (Approval Matrix)

- Aturan di `MASTER_APPROVAL_MATRIX` dipilih berdasarkan **modul + kategori + rentang nominal**; aturan aktif dengan prioritas terkecil yang cocok dipakai.
- Tahap yang tersedia: `FINANCE`, `HR`, `COO`, `GA`, atau `NONE` (tanpa persetujuan). Contoh: anggaran < Rp 1 jt cukup `HR`, ≥ Rp 50 jt `FINANCE>HR>COO`.
- Status anggaran: Draft → Waiting Finance → Waiting HR → Waiting COO → Approved → Completed (atau Rejected / Revision Required).
- Setiap keputusan menyimpan: nama & role approver, waktu, keputusan, catatan, nominal diajukan, nominal disetujui (approver dapat memangkas nominal).
- Pembuat/pengaju tidak dapat memutuskan pengajuannya sendiri; satu orang hanya dapat memutuskan satu tahap per siklus pengajuan.
- Realisasi anggaran dihitung otomatis dari **Expense Tracking** yang mereferensikan anggaran. Biaya yang melebihi sisa anggaran ditolak
  (atur `ALLOW_OVER_BUDGET` di Pengaturan bila kebijakan berbeda). Notifikasi dikirim saat realisasi ≥ `BUDGET_WARNING_PERCENT` (default 90%) dan saat melebihi 100%.

## 6. Keamanan

- Password di-hash **PBKDF2-HMAC-SHA256** (5.000 iterasi, salt acak per pengguna). Tidak ada password teks biasa di Sheets; hash tidak pernah dikirim ke browser.
- Sesi berupa token acak 256-bit di CacheService; timeout 30 menit tanpa aktivitas (server & browser), maksimum 12 jam.
- Akun terkunci otomatis setelah 5 kali gagal login; hanya GA yang dapat membukanya.
- Seluruh input divalidasi di server (tipe, wajib, pilihan, panjang, format tanggal/email/telepon, tipe & ukuran file maks. 5 MB).
- Nilai teks diawali `= + - @` dinetralkan (anti formula injection); angka berawalan 0 (telepon, kode) tetap utuh.
- Semua penulisan memakai `LockService` + ID unik berformat `PREFIX-YYYYMM-NNNN` (mis. `GA-AST-202612-0001`); identitas data tidak pernah memakai nomor baris.
- Tidak ada penghapusan permanen dari aplikasi: data **diarsipkan** dengan alasan wajib dan dapat dipulihkan.
- File di Drive tidak dibagikan publik; unduhan melalui server setelah cek hak akses modul.
- Audit Log mencatat login/logout/gagal login, akun, role, reset password, tambah/ubah/arsip data, pengajuan, persetujuan/penolakan, perubahan status, akses ditolak.
  Error tak terduga dicatat di ERROR_LOG dan pengguna menerima kode error untuk dilaporkan.
- Backup otomatis harian ke folder `AEI_GA_BACKUP` (menyimpan 30 backup terakhir) + tombol **Backup Sekarang**; tercatat di SYNC_LOG.

## 7. Pengujian lokal

Folder `tests/` berisi simulator layanan Apps Script (Sheets, Drive, Cache, Lock, Utilities) sehingga backend dapat diuji tanpa Google.

```bash
cd tests && npm install
```
```bash
node backend.test.js
```
```bash
node ui.test.js
```
```bash
node ui-server.js
```

- `backend.test.js`: 64 skenario end-to-end (login, wajib ganti password, kunci akun, RBAC, CRUD, validasi, file, mutasi aset,
  maintenance, procurement, approval Finance→HR→COO, larangan self-approval, kontrol anggaran, laporan, arsip, audit, notifikasi, backup,
  sumber data & sinkronisasi). Rincian dan hal yang belum terverifikasi: [docs/PENGUJIAN.md](docs/PENGUJIAN.md).
- `ui.test.js`: uji UI di Chromium (Playwright) + screenshot ke `tests/screenshots/`.
- `ui-server.js`: menjalankan aplikasi secara lokal di <http://localhost:8787> dengan database di memori (data hilang saat server dihentikan).

## 8. Catatan operasional

- Kuota Apps Script (akun Gmail biasa: waktu eksekusi 6 menit/permintaan, kuota harian) cukup untuk skala GA; untuk penggunaan berat disarankan Google Workspace.
- Library Chart.js, SheetJS, dan jsPDF dimuat dari CDN jsDelivr; perangkat pengguna memerlukan akses internet ke `cdn.jsdelivr.net`.
- Zona waktu sistem: Asia/Jakarta (WIB).
