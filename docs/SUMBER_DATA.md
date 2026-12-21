# Menambahkan Spreadsheet Sumber Data

Master database (`AEI_DATABASE_GENERAL_AFFAIRS`) dapat menampung **link ke spreadsheet lain**. Dashboard
membaca spreadsheet tersebut, menyalin isinya ke master database, lalu menampilkannya di menu **Sumber Data**
dan di kartu **Sumber Data Spreadsheet** pada Dashboard Overview.

## Cara kerja

```
Spreadsheet sumber (cabang/divisi)  ──baca saja──▶  GA_SOURCE_DATA (master)  ──▶  Dashboard, tabel, ekspor
        ▲ diisi manual oleh tim                         ▲ sinkronisasi harian 05.00 WIB
                                                        ▲ atau tombol "Sinkronkan" (GA)
```

- Daftar link disimpan di sheet **`MASTER_DATA_SOURCE`**, satu baris per tab spreadsheet.
- Hasil sinkronisasi disimpan di sheet **`GA_SOURCE_DATA`**: satu baris = satu baris di sumber.
- **Spreadsheet sumber tidak pernah diubah** oleh dashboard.
- Identitas setiap baris adalah **nilai Kolom Kunci** (mis. "Kode Aset"), **bukan nomor baris**. Karena itu
  menyisipkan, menghapus, atau mengurutkan ulang baris di sumber tidak merusak data.
- Baris yang dihapus dari sumber **tidak dihapus** dari master. Baris itu ditandai `IS_DELETED_AT_SOURCE = TRUE`
  dan disembunyikan dari tampilan, dan riwayatnya tetap ada. Kalau baris itu muncul lagi, tandanya dicabut.
- Setiap sinkronisasi dicatat di **`SYNC_LOG`** dengan status `SUCCESS`, `PARTIAL` (ada baris ditolak) atau `FAILED`.
  Status terakhir juga disimpan di `MASTER_DATA_SOURCE`. Kalau ada sumber yang gagal, GA mendapat notifikasi.
- Link setiap sumber otomatis tercantum di tab **`DAFTAR_LINK`** pada master database.

## Syarat spreadsheet sumber

1. **Akses.** Akun Google yang men-deploy Web App (pemilik script) harus punya akses minimal **Viewer**
   ke spreadsheet sumber. Tanpa akses itu sinkronisasi gagal dengan pesan
   "Spreadsheet sumber tidak dapat dibuka…".
2. **Satu baris header.** Judul kolom ada di satu baris (default baris 1). Setiap judul harus unik.
   Kolom tanpa judul diabaikan.
3. **Kolom kunci (sangat disarankan).** Siapkan satu kolom berisi ID unik per baris, mis. `Kode Aset`,
   `No. Tiket`, atau `No. Nota`. Baris yang kunci-nya kosong atau ganda **ditolak**. Baris lain tetap
   masuk, dan pesannya menyebut nomor baris yang perlu diperbaiki.
   Kalau kolom kunci dikosongkan, baris dikenali dari isinya. Akibatnya, baris yang diedit tercatat
   sebagai baris baru dan versi lamanya ditandai hilang.
4. **Data mulai tepat di bawah header**, tanpa baris total atau judul tambahan di tengah tabel. Baris yang
   seluruhnya kosong dilewati.
5. Tanggal boleh berupa format tanggal Sheets; dashboard menyimpannya sebagai `yyyy-MM-dd`.
   Angka disimpan sebagai angka.

## Langkah menambahkan spreadsheet baru (role GA)

1. Di spreadsheet sumber, klik **Share** lalu tambahkan email akun pemilik script sebagai **Viewer**.
2. Salin link spreadsheet dari address bar, mis. `https://docs.google.com/spreadsheets/d/1AbC…/edit#gid=0`.
3. Di dashboard, buka **Sumber Data → Daftar Sumber → Tambah**, lalu isi:

   | Kolom | Isi |
   |---|---|
   | Nama Sumber | Nama yang mudah dikenali, mis. "Aset Cabang Bandung" |
   | Link Spreadsheet | Link dari langkah 2 |
   | Nama Sheet (tab) | Nama tab **persis**, mis. `Data Aset` |
   | Jenis Data | Aset, Maintenance, Pengadaan, Anggaran, Biaya, Vendor, Permintaan GA, Outlet, atau Lainnya |
   | Lokasi | Isi bila seluruh isi tab milik satu cabang. Dipakai untuk filter lokasi |
   | Baris Header | Nomor baris judul kolom (biasanya `1`) |
   | Kolom Kunci | Judul kolom ID unik, mis. `Kode Aset` |
   | Aktif | `Ya` agar ikut sinkronisasi harian |

4. Klik **Simpan**. Sistem mengambil ID spreadsheet dari link dan menolak:
   - link yang bukan Google Sheets;
   - link ke master database itu sendiri;
   - tab yang sudah terdaftar.
5. Buka sumber yang baru dibuat, lalu klik **Tes Koneksi**. Sistem menampilkan judul kolom yang terbaca,
   5 baris contoh, jumlah baris yang akan ditolak beserta alasannya, dan daftar tab di file itu.
   Tes ini tidak menyimpan apa pun.
6. Klik **Sinkronkan Sekarang**. Hasilnya (baru, berubah, tetap, hilang dari sumber, ditolak) tampil di layar
   dan dicatat di SYNC_LOG.
7. Lihat datanya di **Sumber Data → Data Tersinkron**. Di sana tersedia filter per sumber, jenis data, dan lokasi,
   pencarian, serta ekspor Excel/PDF.

Satu spreadsheet dengan beberapa tab didaftarkan sebagai **beberapa sumber** (satu per tab).

## Mengubah, menonaktifkan, dan menghapus

- **Ubah** (mis. nama tab berganti): buka sumber, klik **Edit**, lalu **Sinkronkan Sekarang**.
- **Nonaktifkan sementara**: ubah `Aktif` menjadi `Tidak`. Sumber tidak ikut sinkronisasi harian, tapi datanya tetap terlihat.
- **Hentikan**: klik **Arsipkan** dengan mengisi alasan. Data sumber tersebut disembunyikan dari tampilan dan
  dapat dipulihkan. Tidak ada penghapusan permanen dari aplikasi.

## Mengatasi kegagalan sinkronisasi

| Pesan | Penyebab & solusi |
|---|---|
| Spreadsheet sumber tidak dapat dibuka… | Link salah, file dihapus, atau akun pemilik script belum diberi akses. Bagikan file ke akun tersebut. |
| Sheet "X" tidak ditemukan… Sheet yang tersedia: … | Nama tab berubah atau salah ketik. Edit `Nama Sheet` sesuai daftar di pesan. |
| Kolom kunci "X" tidak ditemukan… | Judul kolom kunci berubah. Edit `Kolom Kunci` sesuai daftar kolom di pesan. |
| Judul kolom "X" muncul lebih dari sekali | Ganti nama salah satu kolom di spreadsheet sumber. |
| Baris N: kolom kunci kosong / duplikat (status PARTIAL) | Lengkapi atau perbaiki ID di baris tersebut. Baris lain sudah masuk. |
| Batas waktu eksekusi Google tercapai | Terlalu banyak sumber dalam satu proses (batas Google 6 menit). Klik **Sinkronkan Semua** lagi untuk melanjutkan sisanya. |

Saat sinkronisasi gagal, **data hasil sinkronisasi sebelumnya tidak dihapus**.

## Batasan yang perlu diketahui

- Sinkronisasi otomatis berjalan **sekali sehari** (05.00 WIB). Untuk data terbaru, GA menekan **Sinkronkan**.
- Data sumber ditampilkan, dicari, difilter, dan diekspor apa adanya. Data ini **belum digabung otomatis**
  ke modul GA (mis. baris aset dari sumber tidak otomatis menjadi data Asset Management), karena susunan kolom
  tiap spreadsheet berbeda. Pemetaan kolom ke modul dapat ditambahkan setelah struktur spreadsheet sumber diketahui.
- Kapasitas Google Sheets: maksimal 10 juta sel per file master. Satu baris sumber disimpan sebagai satu sel
  JSON (maks. ±49.000 karakter per baris).
