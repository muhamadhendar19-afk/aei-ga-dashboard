# Panduan Penggunaan – Dashboard General Affairs AEI

Role di sistem: **COO**, **HR** (disebut juga HRGA), **ADMIN**, dan **GA**. Semua hak akses diperiksa di server.
Menu yang tidak boleh Anda akses tidak tampil, dan permintaan langsung ke server pun ditolak.

## Untuk semua pengguna

**Login**
1. Buka URL dashboard yang dibagikan GA.
2. Masukkan username dan password. Ikon mata menampilkan atau menyembunyikan password.
3. Pada login pertama, atau setelah password di-reset, Anda **wajib mengganti password**
   (minimal 8 karakter, mengandung huruf dan angka).

**Keamanan akun**
- Sesi berakhir setelah **30 menit tanpa aktivitas**. Login ulang bila diminta.
- Setelah **5 kali salah password**, akun terkunci. Hubungi GA untuk membukanya.
- Ganti password kapan saja lewat menu profil (kanan atas) → **Ganti Password**. **Keluar** juga ada di menu itu.

**Notifikasi.** Ikon lonceng menampilkan pengajuan yang menunggu Anda, perubahan status, peringatan anggaran,
dan kegagalan sinkronisasi. Klik notifikasi untuk menandainya dibaca.

**Mencari dan mengekspor.** Setiap daftar data punya kotak pencarian, filter, dan tombol **Excel**.
Laporan lengkap ada di **Monitoring & Reporting** (Excel atau PDF berkop logo).

---

## COO

Fokus: memantau seluruh kegiatan GA dan memutuskan persetujuan sesuai Approval Matrix.

| Tugas | Caranya |
|---|---|
| Melihat kondisi GA | **Dashboard Overview**: KPI, grafik anggaran vs realisasi, biaya per cabang, status permintaan/maintenance/procurement, dan status sumber data. Filter tahun dan lokasi ada di atas. |
| Menyetujui pengajuan | Menu **Persetujuan** atau kartu "Menunggu Persetujuan Anda" di dashboard. Klik **Tinjau**, lalu pilih **Setujui** (nominal disetujui boleh lebih kecil dari yang diajukan), **Tolak**, atau **Minta Revisi**. Catatan wajib untuk tolak/revisi. |
| Melihat riwayat keputusan | Buka detail pengajuan, lalu bagian **Riwayat Persetujuan**. |
| Laporan | **Monitoring & Reporting**: pilih jenis laporan, periode (bulanan/tahunan), cakupan (semua/HO/cabang), lalu ekspor Excel/PDF. |
| Audit | **Audit & System Log**: aktivitas pengguna, error sistem, dan riwayat sinkronisasi/backup. |
| Data spreadsheet sumber | **Sumber Data → Data Tersinkron**: lihat, cari, dan ekspor (tidak bisa mengubah atau menjalankan sinkronisasi). |

COO **tidak dapat** menambah, mengubah, atau mengarsipkan data GA, dan tidak dapat mengelola pengguna.

## HR (HRGA)

Fokus: persetujuan tahap HR dan pemantauan.

| Tugas | Caranya |
|---|---|
| Menyetujui pengajuan tahap HR | Menu **Persetujuan**. Default Approval Matrix: anggaran **FINANCE → HR → COO**, procurement **HR → COO**, maintenance **HR**. |
| Memantau | Dashboard, seluruh modul GA (lihat saja), **Monitoring & Reporting**, dan **Sumber Data** (lihat saja). |
| Ekspor | Tombol Excel di setiap modul, laporan Excel/PDF. |

HR **tidak dapat** mengubah data GA, mengelola pengguna, atau membuka Audit Log (kecuali GA mengubah matriks hak akses).
HR juga tidak pernah dapat menyetujui pengajuan yang dibuatnya sendiri.

## ADMIN

Default: **hanya melihat dan mengekspor**. GA dapat memberi izin tambahan per orang, mis. `asset.create`,
atau `approval.finance` untuk menjadi approver tahap **FINANCE**.

## GA (pengelola sistem)

| Area | Yang dilakukan GA |
|---|---|
| **Master Data** | Outlet/lokasi (HO & cabang), kategori aset/anggaran/biaya, dan **Approval Matrix** (urutan approver per modul, kategori, dan nominal). Isi master data lebih dulu sebelum transaksi. |
| **Permintaan GA** | Mencatat dan memproses permintaan: Open → In Progress → Completed (Pending/Rejected/Cancelled wajib dengan catatan). |
| **Asset Management** | Tambah aset (foto, dokumen), **Mutasi / Penghapusan** (pindah lokasi, ganti PIC, ubah status, hapus aset dengan alasan). Riwayat mutasi dan perawatan ada di detail aset. |
| **Maintenance** | Tiket kerusakan, ajukan persetujuan, **Update Progress**, lalu selesai (wajib biaya aktual dan bukti penyelesaian). Tiket lewat jadwal ditandai otomatis setiap hari. |
| **Procurement** | Pengadaan dengan perbandingan penawaran vendor, persetujuan, **Ordered** (bukti PO/invoice), **Catat Penerimaan**, lalu Completed (bukti bayar). |
| **Budget** | Ajukan anggaran, ikuti alur Finance → HR → COO. Realisasi dan sisa dihitung otomatis dari Expense. |
| **Expense Tracking** | Catat biaya dengan nota (wajib). Biaya yang melebihi sisa anggaran ditolak (lihat pengaturan `ALLOW_OVER_BUDGET`). |
| **Vendor** | Database vendor, **Evaluasi Vendor** (skor 1–5), riwayat transaksi. |
| **Sumber Data** | Daftarkan link spreadsheet lain, **Tes Koneksi**, **Sinkronkan**. Lihat [SUMBER_DATA.md](SUMBER_DATA.md). |
| **User & Account** | Buat akun (password sementara tampil sekali), ubah role, reset password, status Active/Inactive/Locked, aktivitas akun, **Hak Akses per Role**, **Pengaturan & Backup**. |
| **Audit & System Log** | Audit log, error log (kode `ERR-…` yang dilaporkan pengguna dapat dicari di sini), sync log. |

Aturan penting untuk GA:
- GA **tidak dapat menyetujui pengajuannya sendiri**. GA hanya menjadi approver bila tercantum di Approval Matrix.
- Data tidak dihapus permanen: **Arsipkan** (alasan wajib), lalu **Pulihkan** bila perlu.
- Sistem selalu menyisakan minimal satu akun GA aktif. GA tidak dapat menonaktifkan atau menurunkan role dirinya sendiri.
- Kalau semua akun GA terkunci, pemilik script menjalankan `resetGaPasswordFromEditor('ga.admin')` dari editor Apps Script.

## Kode error

Kalau muncul pesan "Terjadi kesalahan sistem… (Kode error: ERR-…)", catat kodenya dan kirim ke GA. GA dapat melihat detailnya
di **Audit & System Log → Error Log**.
