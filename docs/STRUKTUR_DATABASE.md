# Struktur Database – AEI_DATABASE_GENERAL_AFFAIRS

> Dokumen ini dibuat otomatis oleh `node tools/gen_schema_doc.js` dari kode di `src/`. Jangan diedit manual.

Satu file Google Sheets (master database) berisi sheet di bawah ini. Baris 1 setiap sheet adalah header; aplikasi membaca kolom **berdasarkan nama header**, bukan posisi, dan setiap data diidentifikasi oleh kolom ID unik (bukan nomor baris).

**Kolom sistem** (ada di setiap sheet modul): `CREATED_AT`, `CREATED_BY`, `CREATED_BY_NAME`, `UPDATED_AT`, `UPDATED_BY`, `IS_ARCHIVED`, `ARCHIVED_AT`, `ARCHIVED_BY`.  
**Kolom persetujuan** (modul dengan approval): `APPROVAL_STEPS`, `CURRENT_STEP`, `SUBMITTED_AT`, `SUBMITTED_BY`, `LAST_APPROVAL_NOTE`.

`DAFTAR_LINK` (tab pertama) adalah halaman navigasi berisi link, dibuat ulang otomatis; bukan tabel data.

## Daftar sheet

| Sheet | Isi | Format ID |
|---|---|---|
| [`USERS`](#users) | Akun pengguna (password tersimpan sebagai hash) | - |
| [`MASTER_OUTLET`](#master_outlet) | Master Head Office & cabang | `MST-OTL-YYYYMM-NNNN` |
| [`MASTER_VENDOR`](#master_vendor) | Master vendor | `MST-VND-YYYYMM-NNNN` |
| [`MASTER_ASSET_CATEGORY`](#master_asset_category) | Master kategori aset | `MST-ACT-YYYYMM-NNNN` |
| [`MASTER_BUDGET_CATEGORY`](#master_budget_category) | Master kategori anggaran | `MST-BCT-YYYYMM-NNNN` |
| [`MASTER_EXPENSE_CATEGORY`](#master_expense_category) | Master kategori biaya | `MST-ECT-YYYYMM-NNNN` |
| [`MASTER_APPROVAL_MATRIX`](#master_approval_matrix) | Aturan urutan persetujuan | `MST-APM-YYYYMM-NNNN` |
| [`MASTER_DATA_SOURCE`](#master_data_source) | Daftar link spreadsheet sumber data | `MST-SRC-YYYYMM-NNNN` |
| [`GA_REQUEST`](#ga_request) | Permintaan GA | `GA-REQ-YYYYMM-NNNN` |
| [`GA_ASSET`](#ga_asset) | Data aset | `GA-AST-YYYYMM-NNNN` |
| [`GA_ASSET_MUTATION`](#ga_asset_mutation) | Riwayat mutasi aset | - |
| [`GA_MAINTENANCE`](#ga_maintenance) | Maintenance & perbaikan | `GA-MTN-YYYYMM-NNNN` |
| [`GA_PROCUREMENT`](#ga_procurement) | Pengadaan | `GA-PRC-YYYYMM-NNNN` |
| [`GA_BUDGET`](#ga_budget) | Pengajuan & realisasi anggaran | `GA-BDG-YYYYMM-NNNN` |
| [`GA_APPROVAL`](#ga_approval) | Riwayat persetujuan | - |
| [`GA_EXPENSE`](#ga_expense) | Biaya operasional GA | `GA-EXP-YYYYMM-NNNN` |
| [`GA_VENDOR`](#ga_vendor) | Evaluasi vendor | - |
| [`GA_DOCUMENTS`](#ga_documents) | Daftar dokumen/lampiran di Google Drive | - |
| [`GA_SOURCE_DATA`](#ga_source_data) | Data hasil sinkronisasi dari spreadsheet sumber | - |
| [`AUDIT_LOG`](#audit_log) | Log aktivitas pengguna | - |
| [`ERROR_LOG`](#error_log) | Log error sistem | - |
| [`SYNC_LOG`](#sync_log) | Log sinkronisasi, backup, dan pekerjaan terjadwal | - |
| [`NOTIFICATION_LOG`](#notification_log) | Notifikasi | - |
| [`SYSTEM_SETTINGS`](#system_settings) | Pengaturan sistem | - |

## USERS

Akun pengguna (password tersimpan sebagai hash).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `USER_ID` |  |  |  |
| `USERNAME` |  |  |  |
| `FULL_NAME` |  |  |  |
| `EMAIL` |  |  |  |
| `PHONE` |  |  |  |
| `ROLE` |  |  |  |
| `OUTLET_ID` |  |  |  |
| `PASSWORD_HASH` |  |  |  |
| `MUST_CHANGE_PASSWORD` |  |  |  |
| `STATUS` |  |  |  |
| `FAILED_ATTEMPTS` |  |  |  |
| `LAST_LOGIN` |  |  |  |
| `PASSWORD_CHANGED_AT` |  |  |  |
| `EXTRA_PERMISSIONS` |  |  |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |

## MASTER_OUTLET

Master Head Office & cabang. Dikelola modul **Outlet / Lokasi** (izin `master.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `OUTLET_ID` | ID unik, dibuat sistem | teks |  |
| `OUTLET_CODE` | Kode Outlet | text | ✔ |
| `OUTLET_NAME` | Nama Outlet / Lokasi | text | ✔ |
| `OUTLET_TYPE` | Tipe (Head Office / Cabang) | select | ✔ |
| `CITY` | Kota | text |  |
| `ADDRESS` | Alamat | textarea |  |
| `PIC_NAME` | PIC Outlet | text |  |
| `PHONE` | Telepon | phone |  |
| `STATUS` | Status (Aktif / Tidak Aktif) | select | ✔ |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## MASTER_VENDOR

Master vendor. Dikelola modul **Vendor** (izin `vendor.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `VENDOR_ID` | ID unik, dibuat sistem | teks |  |
| `VENDOR_NAME` | Nama Vendor | text | ✔ |
| `PIC_NAME` | Nama PIC | text | ✔ |
| `PHONE` | Nomor Telepon | phone | ✔ |
| `EMAIL` | Email | email |  |
| `ADDRESS` | Alamat | textarea |  |
| `CATEGORY` | Kategori Vendor (Kontraktor & Renovasi / Elektrikal / AC & Pendingin / Keamanan & CCTV / IT & Jaringan / ATK & Perlengkapan / Kebersihan / Transportasi & Ekspedisi / Furnitur / Lainnya) | select | ✔ |
| `PRODUCTS` | Produk / Jasa | textarea | ✔ |
| `NPWP` | NPWP | text |  |
| `BANK_ACCOUNT` | Rekening Bank | text |  |
| `PARTNERSHIP_STATUS` | Status Kerja Sama (Aktif / Tidak Aktif / Blacklist) | select | ✔ |
| `CONTRACT_END` | Akhir Kontrak | date |  |
| `LEGAL_DOCS` | Dokumen Legal Vendor | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `NOTES` | Catatan | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## MASTER_ASSET_CATEGORY

Master kategori aset. Dikelola modul **Kategori Aset** (izin `master.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `CATEGORY_ID` | ID unik, dibuat sistem | teks |  |
| `CATEGORY_CODE` | Kode | text |  |
| `CATEGORY_NAME` | Nama Kategori | text | ✔ |
| `DESCRIPTION` | Keterangan | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## MASTER_BUDGET_CATEGORY

Master kategori anggaran. Dikelola modul **Kategori Anggaran** (izin `master.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `CATEGORY_ID` | ID unik, dibuat sistem | teks |  |
| `CATEGORY_CODE` | Kode | text |  |
| `CATEGORY_NAME` | Nama Kategori | text | ✔ |
| `DESCRIPTION` | Keterangan | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## MASTER_EXPENSE_CATEGORY

Master kategori biaya. Dikelola modul **Kategori Biaya** (izin `master.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `CATEGORY_ID` | ID unik, dibuat sistem | teks |  |
| `CATEGORY_CODE` | Kode | text |  |
| `CATEGORY_NAME` | Nama Kategori | text | ✔ |
| `DESCRIPTION` | Keterangan | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## MASTER_APPROVAL_MATRIX

Aturan urutan persetujuan. Dikelola modul **Approval Matrix** (izin `master.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `RULE_ID` | ID unik, dibuat sistem | teks |  |
| `MODULE` | Modul (BUDGET / PROCUREMENT / MAINTENANCE) | select | ✔ |
| `CATEGORY` | Kategori (ID/nama, * = semua) | text | ✔ |
| `MIN_AMOUNT` | Nominal Minimum | currency | ✔ |
| `MAX_AMOUNT` | Nominal Maksimum (kosong = tak terbatas) | currency |  |
| `STEPS` | Urutan Approver | text | ✔ |
| `PRIORITY` | Prioritas (angka kecil diperiksa lebih dulu) | number | ✔ |
| `ACTIVE` | Aktif (Ya / Tidak) | select | ✔ |
| `DESCRIPTION` | Keterangan | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## MASTER_DATA_SOURCE

Daftar link spreadsheet sumber data. Dikelola modul **Sumber Data Spreadsheet** (izin `source.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `SOURCE_ID` | ID unik, dibuat sistem | teks |  |
| `SOURCE_NAME` | Nama Sumber | text | ✔ |
| `SPREADSHEET_URL` | Link Spreadsheet | text | ✔ |
| `SHEET_NAME` | Nama Sheet (tab) | text | ✔ |
| `DATASET` | Jenis Data (Aset / Maintenance / Pengadaan / Anggaran / Biaya / Vendor / Permintaan GA / Outlet / Lainnya) | select | ✔ |
| `OUTLET_ID` | Lokasi (opsional) (ID dari master outlet) | select |  |
| `HEADER_ROW` | Baris Header | number | ✔ |
| `KEY_COLUMN` | Kolom Kunci (ID unik) | text |  |
| `ACTIVE` | Aktif (Ya / Tidak) | select | ✔ |
| `NOTES` | Catatan | textarea |  |
| `SPREADSHEET_ID` | ID Spreadsheet – diisi sistem | text |  |
| `SOURCE_HEADERS` | Kolom Terbaca – diisi sistem | textarea |  |
| `LAST_SYNC_AT` | Sinkronisasi Terakhir – diisi sistem | text |  |
| `LAST_SYNC_STATUS` | Status Sinkronisasi – diisi sistem | text |  |
| `LAST_SYNC_ROWS` | Jumlah Baris Aktif – diisi sistem | number |  |
| `LAST_SYNC_MESSAGE` | Pesan Sinkronisasi – diisi sistem | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_REQUEST

Permintaan GA. Dikelola modul **Permintaan GA** (izin `request.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `REQUEST_ID` | ID unik, dibuat sistem | teks |  |
| `REQUEST_DATE` | Tanggal Permintaan | date | ✔ |
| `OUTLET_ID` | Lokasi (ID dari master outlet) | select | ✔ |
| `REQUESTER_NAME` | Nama Pemohon | text | ✔ |
| `REQUEST_TYPE` | Jenis Permintaan (ATK & Perlengkapan / Fasilitas & Gedung / Kebersihan / Keamanan / Kendaraan / Dokumen & Perizinan / Lainnya) | select | ✔ |
| `TITLE` | Judul Permintaan | text | ✔ |
| `DESCRIPTION` | Deskripsi | textarea | ✔ |
| `PRIORITY` | Prioritas (Critical / High / Medium / Low) | select | ✔ |
| `NEEDED_DATE` | Tanggal Dibutuhkan | date |  |
| `ATTACHMENTS` | Lampiran | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `STATUS` | Status (Open / In Progress / Pending / Completed / Rejected / Cancelled) – diisi sistem | select |  |
| `RESOLUTION_NOTE` | Catatan Penyelesaian – diisi sistem | textarea |  |
| `COMPLETED_AT` | Tanggal Selesai – diisi sistem | text |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_ASSET

Data aset. Dikelola modul **Aset** (izin `asset.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `ASSET_ID` | ID unik, dibuat sistem | teks |  |
| `ASSET_NAME` | Nama Aset | text | ✔ |
| `CATEGORY` | Kategori Aset (ID dari master assetCategory) | select | ✔ |
| `BRAND` | Merek | text |  |
| `SPECIFICATION` | Spesifikasi | textarea |  |
| `SERIAL_NUMBER` | Nomor Seri | text |  |
| `PURCHASE_DATE` | Tanggal Pembelian | date | ✔ |
| `PURCHASE_PRICE` | Harga Pembelian | currency | ✔ |
| `OUTLET_ID` | Lokasi Aset (ID dari master outlet) | select | ✔ |
| `PIC_NAME` | Penanggung Jawab | text | ✔ |
| `CONDITION` | Kondisi (Baik / Cukup / Rusak Ringan / Rusak Berat) | select | ✔ |
| `STATUS` | Status Aset (Aktif / Digunakan / Dalam perbaikan / Rusak / Hilang) | select | ✔ |
| `PHOTO` | Foto Aset | image (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `DOCUMENTS` | Dokumen Pendukung | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `NOTES` | Catatan | textarea |  |
| `DISPOSAL_DATE` | Tanggal Penghapusan – diisi sistem | date |  |
| `DISPOSAL_REASON` | Alasan Penghapusan – diisi sistem | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_ASSET_MUTATION

Riwayat mutasi aset.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `MUTATION_ID` |  |  |  |
| `ASSET_ID` |  |  |  |
| `MUTATION_TYPE` |  |  |  |
| `MUTATION_DATE` |  |  |  |
| `FROM_OUTLET` |  |  |  |
| `TO_OUTLET` |  |  |  |
| `FROM_PIC` |  |  |  |
| `TO_PIC` |  |  |  |
| `FROM_STATUS` |  |  |  |
| `TO_STATUS` |  |  |  |
| `REASON` |  |  |  |
| `DOCUMENTS` |  |  |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |

## GA_MAINTENANCE

Maintenance & perbaikan. Dikelola modul **Maintenance** (izin `maintenance.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `TICKET_ID` | ID unik, dibuat sistem | teks |  |
| `REPORT_DATE` | Tanggal Laporan | date | ✔ |
| `OUTLET_ID` | Lokasi (ID dari master outlet) | select | ✔ |
| `ASSET_ID` | Aset Terkait (opsional) (ID dari master asset) | select |  |
| `REPORTER_NAME` | Nama Pelapor | text | ✔ |
| `DAMAGE_CATEGORY` | Kategori Kerusakan (Bangunan / Listrik / Air & Sanitasi / AC & Pendingin / Keamanan & CCTV / Brankas & Etalase / IT & Jaringan / Kendaraan / Furnitur / Lainnya) | select | ✔ |
| `DESCRIPTION` | Deskripsi Masalah | textarea | ✔ |
| `DAMAGE_PHOTO` | Foto Kerusakan | image (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `PRIORITY` | Tingkat Prioritas (Critical / High / Medium / Low) | select | ✔ |
| `ESTIMATED_COST` | Estimasi Biaya | currency | ✔ |
| `VENDOR_ID` | Vendor Pelaksana (ID dari master vendor) | select |  |
| `SCHEDULED_DATE` | Jadwal Pengerjaan | date |  |
| `STATUS` | Status (Open / Under Review / Waiting Approval / In Progress / Completed / Rejected / Cancelled) – diisi sistem | select |  |
| `PROGRESS` | Progress (%) – diisi sistem | number |  |
| `WORK_NOTE` | Catatan Pekerjaan – diisi sistem | textarea |  |
| `ACTUAL_COST` | Biaya Aktual – diisi sistem | currency |  |
| `RESULT_PHOTO` | Foto Hasil Perbaikan – diisi sistem | image (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `COMPLETION_PROOF` | Bukti Penyelesaian – diisi sistem | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `COMPLETED_AT` | Tanggal Selesai – diisi sistem | text |  |
| `APPROVAL_STEPS` | Kolom persetujuan | sistem |  |
| `CURRENT_STEP` | Kolom persetujuan | sistem |  |
| `SUBMITTED_AT` | Kolom persetujuan | sistem |  |
| `SUBMITTED_BY` | Kolom persetujuan | sistem |  |
| `LAST_APPROVAL_NOTE` | Kolom persetujuan | sistem |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_PROCUREMENT

Pengadaan. Dikelola modul **Procurement** (izin `procurement.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `PROCUREMENT_ID` | ID unik, dibuat sistem | teks |  |
| `REQUEST_DATE` | Tanggal Permintaan | date | ✔ |
| `OUTLET_ID` | Lokasi Pemohon (ID dari master outlet) | select | ✔ |
| `REQUESTER_NAME` | Nama Pemohon | text | ✔ |
| `ITEM_NAME` | Nama Barang / Jasa | text | ✔ |
| `PROCUREMENT_CATEGORY` | Kategori Pengadaan (Barang / Jasa / ATK & Perlengkapan / Peralatan Kantor / Peralatan Keamanan / IT & Elektronik / Furnitur / Renovasi / Lainnya) | select | ✔ |
| `QUANTITY` | Jumlah | number | ✔ |
| `UNIT` | Satuan | text |  |
| `SPECIFICATION` | Spesifikasi | textarea |  |
| `ESTIMATED_PRICE` | Estimasi Harga Satuan | currency | ✔ |
| `VENDOR_ID` | Vendor Terpilih (ID dari master vendor) | select |  |
| `VENDOR_QUOTES` | Perbandingan Penawaran Vendor | quotes |  |
| `BUDGET_REF` | Referensi Anggaran (ID dari master budget) | select |  |
| `TOTAL_AMOUNT` | Total Pengajuan – diisi sistem | currency |  |
| `STATUS` | Status (Draft / Submitted / Under Review / Waiting Approval / Approved / Rejected / Ordered / Received / Completed) – diisi sistem | select |  |
| `PURCHASE_PROOF` | Bukti Pembelian – diisi sistem | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `PAYMENT_PROOF` | Bukti Pembayaran – diisi sistem | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `RECEIPT_PROOF` | Bukti Penerimaan Barang – diisi sistem | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `RECEIVER_NAME` | Nama Penerima – diisi sistem | text |  |
| `RECEIVED_DATE` | Tanggal Penerimaan – diisi sistem | date |  |
| `ORDERED_AT` | Tanggal Order – diisi sistem | text |  |
| `COMPLETED_AT` | Tanggal Selesai – diisi sistem | text |  |
| `APPROVAL_STEPS` | Kolom persetujuan | sistem |  |
| `CURRENT_STEP` | Kolom persetujuan | sistem |  |
| `SUBMITTED_AT` | Kolom persetujuan | sistem |  |
| `SUBMITTED_BY` | Kolom persetujuan | sistem |  |
| `LAST_APPROVAL_NOTE` | Kolom persetujuan | sistem |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_BUDGET

Pengajuan & realisasi anggaran. Dikelola modul **Anggaran** (izin `budget.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `BUDGET_ID` | ID unik, dibuat sistem | teks |  |
| `TITLE` | Judul Pengajuan | text | ✔ |
| `CATEGORY` | Kategori Anggaran (ID dari master budgetCategory) | select | ✔ |
| `SCOPE` | Cakupan (Head Office / Cabang) | select | ✔ |
| `OUTLET_ID` | Outlet / Lokasi (ID dari master outlet) | select |  |
| `PERIOD_TYPE` | Jenis Periode (Bulanan / Tahunan) | select | ✔ |
| `PERIOD_YEAR` | Tahun | number | ✔ |
| `PERIOD_MONTH` | Bulan (01 / 02 / 03 / 04 / 05 / 06 / 07 / 08 / 09 / 10 / 11 / 12) | select |  |
| `ESTIMATED_COST` | Estimasi Biaya | currency | ✔ |
| `REQUESTED_AMOUNT` | Nominal Pengajuan | currency | ✔ |
| `DESCRIPTION` | Justifikasi / Keterangan | textarea | ✔ |
| `ATTACHMENTS` | Dokumen Pendukung | file (disimpan di Drive, tercatat di GA_DOCUMENTS) |  |
| `APPROVED_AMOUNT` | Nominal Disetujui – diisi sistem | currency |  |
| `REALIZED_AMOUNT` | Realisasi – diisi sistem | currency |  |
| `REMAINING_AMOUNT` | Sisa Anggaran – diisi sistem | currency |  |
| `STATUS` | Status (Draft / Submitted / Under Review / Waiting Finance / Waiting HR / Waiting COO / Approved / Rejected / Revision Required / Completed) – diisi sistem | select |  |
| `REVISION_COUNT` | Jumlah Revisi – diisi sistem | number |  |
| `COMPLETED_AT` | Tanggal Selesai – diisi sistem | text |  |
| `APPROVAL_STEPS` | Kolom persetujuan | sistem |  |
| `CURRENT_STEP` | Kolom persetujuan | sistem |  |
| `SUBMITTED_AT` | Kolom persetujuan | sistem |  |
| `SUBMITTED_BY` | Kolom persetujuan | sistem |  |
| `LAST_APPROVAL_NOTE` | Kolom persetujuan | sistem |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_APPROVAL

Riwayat persetujuan.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `APPROVAL_ID` |  |  |  |
| `MODULE` |  |  |  |
| `REF_ID` |  |  |  |
| `STEP_INDEX` |  |  |  |
| `STEP_ROLE` |  |  |  |
| `APPROVER_ID` |  |  |  |
| `APPROVER_NAME` |  |  |  |
| `APPROVER_ROLE` |  |  |  |
| `DECISION` |  |  |  |
| `NOTE` |  |  |  |
| `REQUESTED_AMOUNT` |  |  |  |
| `APPROVED_AMOUNT` |  |  |  |
| `DECIDED_AT` |  |  |  |

## GA_EXPENSE

Biaya operasional GA. Dikelola modul **Biaya Operasional** (izin `expense.*`).

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `EXPENSE_ID` | ID unik, dibuat sistem | teks |  |
| `TRANSACTION_DATE` | Tanggal Transaksi | date | ✔ |
| `OUTLET_ID` | Lokasi (ID dari master outlet) | select | ✔ |
| `CATEGORY` | Kategori Biaya (ID dari master expenseCategory) | select | ✔ |
| `DESCRIPTION` | Deskripsi | textarea | ✔ |
| `AMOUNT` | Nominal | currency | ✔ |
| `VENDOR_ID` | Vendor (ID dari master vendor) | select |  |
| `BUDGET_REF` | Referensi Pengajuan Anggaran (ID dari master budget) | select |  |
| `REF_MODULE_ID` | Referensi Tiket/Procurement (opsional) | text |  |
| `RECEIPT` | Bukti Transaksi | file (disimpan di Drive, tercatat di GA_DOCUMENTS) | ✔ |
| `PAYMENT_STATUS` | Status Pembayaran (Belum Dibayar / Dibayar Sebagian / Lunas) | select | ✔ |
| `PAYMENT_DATE` | Tanggal Pembayaran | date |  |
| `NOTES` | Catatan | textarea |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |
| `ARCHIVED_AT` | Kolom sistem | sistem |  |
| `ARCHIVED_BY` | Kolom sistem | sistem |  |

## GA_VENDOR

Evaluasi vendor.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `EVALUATION_ID` |  |  |  |
| `VENDOR_ID` |  |  |  |
| `EVALUATION_DATE` |  |  |  |
| `REF_MODULE` |  |  |  |
| `REF_ID` |  |  |  |
| `QUALITY_SCORE` |  |  |  |
| `TIMELINESS_SCORE` |  |  |  |
| `PRICE_SCORE` |  |  |  |
| `SERVICE_SCORE` |  |  |  |
| `TOTAL_SCORE` |  |  |  |
| `NOTE` |  |  |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `CREATED_BY` | Kolom sistem | sistem |  |
| `CREATED_BY_NAME` | Kolom sistem | sistem |  |

## GA_DOCUMENTS

Daftar dokumen/lampiran di Google Drive.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `DOC_ID` |  |  |  |
| `MODULE` |  |  |  |
| `REF_ID` |  |  |  |
| `FIELD` |  |  |  |
| `FILE_NAME` |  |  |  |
| `MIME_TYPE` |  |  |  |
| `SIZE_BYTES` |  |  |  |
| `DRIVE_FILE_ID` |  |  |  |
| `UPLOADED_AT` |  |  |  |
| `UPLOADED_BY` |  |  |  |
| `IS_ARCHIVED` | Kolom sistem | sistem |  |

## GA_SOURCE_DATA

Data hasil sinkronisasi dari spreadsheet sumber.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `RECORD_ID` |  |  |  |
| `SOURCE_ID` |  |  |  |
| `SOURCE_KEY` |  |  |  |
| `DATASET` |  |  |  |
| `OUTLET_ID` |  |  |  |
| `DATA_JSON` |  |  |  |
| `ROW_HASH` |  |  |  |
| `FIRST_SYNC_AT` |  |  |  |
| `LAST_SYNC_AT` |  |  |  |
| `LAST_CHANGED_AT` |  |  |  |
| `IS_DELETED_AT_SOURCE` |  |  |  |

## AUDIT_LOG

Log aktivitas pengguna.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `LOG_ID` |  |  |  |
| `TIMESTAMP` |  |  |  |
| `USER_ID` |  |  |  |
| `USERNAME` |  |  |  |
| `ROLE` |  |  |  |
| `ACTION` |  |  |  |
| `MODULE` |  |  |  |
| `REF_ID` |  |  |  |
| `DETAIL` |  |  |  |

## ERROR_LOG

Log error sistem.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `ERROR_ID` |  |  |  |
| `TIMESTAMP` |  |  |  |
| `USER_ID` |  |  |  |
| `USERNAME` |  |  |  |
| `ACTION` |  |  |  |
| `MESSAGE` |  |  |  |
| `STACK` |  |  |  |
| `PAYLOAD` |  |  |  |

## SYNC_LOG

Log sinkronisasi, backup, dan pekerjaan terjadwal.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `SYNC_ID` |  |  |  |
| `TIMESTAMP` |  |  |  |
| `PROCESS` |  |  |  |
| `STATUS` |  |  |  |
| `DETAIL` |  |  |  |
| `DURATION_MS` |  |  |  |
| `TRIGGERED_BY` |  |  |  |

## NOTIFICATION_LOG

Notifikasi.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `NOTIF_ID` |  |  |  |
| `CREATED_AT` | Kolom sistem | sistem |  |
| `TARGET_USER_ID` |  |  |  |
| `TARGET_ROLE` |  |  |  |
| `TYPE` |  |  |  |
| `TITLE` |  |  |  |
| `MESSAGE` |  |  |  |
| `MODULE` |  |  |  |
| `REF_ID` |  |  |  |
| `READ_BY` |  |  |  |
| `DEDUPE_KEY` |  |  |  |

## SYSTEM_SETTINGS

Pengaturan sistem.

| Kolom | Keterangan | Tipe | Wajib |
|---|---|---|:-:|
| `SETTING_KEY` |  |  |  |
| `SETTING_VALUE` |  |  |  |
| `DESCRIPTION` |  |  |  |
| `UPDATED_AT` | Kolom sistem | sistem |  |
| `UPDATED_BY` | Kolom sistem | sistem |  |
