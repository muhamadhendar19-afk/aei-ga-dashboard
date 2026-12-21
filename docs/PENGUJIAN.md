# Laporan Pengujian

## Lingkungan uji

Apps Script hanya berjalan di server Google. Karena itu pengujian otomatis memakai **simulator** layanan
Apps Script (`tests/gas-mock.js`): SpreadsheetApp, DriveApp, CacheService, LockService, Utilities, ScriptApp.
Simulator meniru perilaku penting Google Sheets: konversi otomatis angka dan tanggal, prefiks apostrof, dan
beberapa file spreadsheet (master + spreadsheet sumber). **Kode backend yang diuji adalah kode yang sama persis**
dengan yang di-deploy (`src/*.gs`), dan UI diuji di Chromium sungguhan.

```bash
cd tests && npm install
```
```bash
node backend.test.js
```
```bash
node ui.test.js
```

Hasil terakhir: **64 tes backend lulus** dan **tes UI lulus**, tanpa error di konsol browser.

## Cakupan per kebutuhan

| Kebutuhan | Yang diuji (backend.test.js) |
|---|---|
| **Login** | password salah ditolak; wajib ganti password di login pertama; modul terkunci sebelum ganti password; password lemah ditolak; token palsu ditolak; akun terkunci setelah 5x gagal; reset password memaksa ganti; akun nonaktif langsung kehilangan sesi; logout mengakhiri sesi; password tersimpan sebagai hash PBKDF2 (dicocokkan dengan implementasi standar Node.js) |
| **Hak akses** | non-GA tidak bisa membuat akun; ADMIN hanya melihat; HR tidak bisa melompati tahap Finance; ADMIN tanpa kewenangan tidak bisa approve; GA tidak bisa menyetujui pengajuannya sendiri; GA tidak bisa menonaktifkan diri sendiri; HR/COO/ADMIN tidak bisa menambah sumber atau menjalankan sinkronisasi; matriks hak akses dapat diatur dan tercatat |
| **Sinkronisasi** | tes koneksi tanpa menyimpan; sinkron awal; sinkron ulang (baris berubah, baru, hilang dari sumber, tanpa duplikat); kunci kosong/ganda ditolak per baris (PARTIAL); sheet/kolom kunci tidak ada; spreadsheet tanpa akses (FAILED, data lama tetap ada); header ganda; sinkronisasi semua sumber + notifikasi GA; job harian; pencatatan SYNC_LOG; backup |
| **Input data** | master data, aset dengan ID otomatis + foto, mutasi aset, maintenance end-to-end, anggaran, biaya, procurement end-to-end, permintaan GA, evaluasi vendor, sumber data |
| **Validasi** | data tidak lengkap ditolak; formula injection dinetralkan; file berbahaya ditolak (dan tidak menyisakan data); outlet wajib untuk anggaran cabang; biaya wajib nota; biaya melebihi sisa anggaran ditolak; aturan Approval Matrix tidak valid ditolak; link spreadsheet bukan Google Sheets ditolak; master database tidak boleh jadi sumber; username duplikat ditolak |
| **Laporan** | dashboard menghitung dari sheet; laporan per modul dan per cabang; laporan biaya per periode/kategori/cabang; ringkasan sumber data; (UI) unduh PDF dan Excel laporan, Excel data sumber |
| **Error handling** | error tak terduga dicatat di ERROR_LOG dengan kode yang ditampilkan ke pengguna; error sumber data menghasilkan pesan yang menyebut penyebab dan pilihan yang benar (mis. daftar tab yang tersedia) |

`ui.test.js` menjalankan alur nyata di browser:
1. Login: password salah, tampil/sembunyi password, wajib ganti password.
2. Input dan validasi form, aset dengan foto, pembuatan akun dengan password sementara.
3. Dashboard, notifikasi, persetujuan HR.
4. Laporan PDF/Excel dan audit log.
5. Sumber Data: tambah link, Tes Koneksi, Sinkronkan, Data Tersinkron, ekspor Excel, kartu di dashboard, link di DAFTAR_LINK.
6. Tampilan mobile dan logout.

## Yang BELUM terverifikasi (dan mengapa)

Bagian-bagian berikut **tidak disimulasikan seolah-olah aktif**. Semuanya baru dapat dipastikan setelah deploy di akun Google Anda.

| Hal | Alasan | Cara memverifikasi |
|---|---|---|
| Aplikasi berjalan di server Google | Deploy hanya bisa dilakukan dari akun Google pemilik spreadsheet | Ikuti README bagian 2, lalu login |
| Kecepatan login (hash PBKDF2 5.000 iterasi) | Kecepatan server Google tidak dapat diukur dari sini | Login pertama setelah deploy; jika terasa lambat (> 5 detik), turunkan `PBKDF2_ITERATIONS` di `Code.gs` |
| Sinkronisasi dengan spreadsheet sumber **asli** | Link spreadsheet sumber Anda belum ada (master database masih kosong) | Daftarkan link di menu Sumber Data, lalu klik **Tes Koneksi** |
| Trigger harian 05.00 WIB | Trigger hanya berjalan di server Google | Esok harinya cek **Audit & System Log → Sync Log** (`DAILY_CHECK`, `SYNC_ALL_SOURCES`, `BACKUP`) |
| Upload/unduh file di Google Drive dan kuota | Drive asli tidak tersedia di simulator | Upload foto aset, lalu buka file dari detail aset |
| Library CDN (Chart.js, SheetJS, jsPDF) | Saat uji dimuat dari paket lokal yang versinya sama | Buka dashboard dan ekspor laporan setelah deploy |

## Fitur yang belum ada

- **Penggabungan otomatis data sumber ke modul GA** (mis. baris aset di spreadsheet cabang menjadi data Asset
  Management): belum dibuat, karena susunan kolom spreadsheet sumber belum diketahui. Saat ini data sumber
  ditampilkan, dicari, difilter, diekspor, dan dipantau, tetapi belum masuk ke perhitungan KPI modul.
- **Notifikasi email/WhatsApp**: notifikasi hanya muncul di dashboard (ikon lonceng).
- **Sinkronisasi lebih sering dari sekali sehari**: dapat ditambahkan (trigger per jam), dengan memperhitungkan kuota Apps Script.
