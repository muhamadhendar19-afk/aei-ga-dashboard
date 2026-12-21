# Panduan Pengembangan (Arsitektur Modular)

## Lapisan

```
Browser (Index.html + Scripts.html + ScriptsViews.html)
   │  google.script.run.api({ token, action, payload })   ← satu pintu masuk
   ▼
Code.gs  api()          cek sesi → cek wajib ganti password → panggil handler di API_ACTIONS
   ▼
Modul bisnis            AssetManagement.gs, Maintenance.gs, …, DataSource.gs
   │  Permissions.require(ctx, 'modul.aksi')   ← hak akses SELALU di server
   ▼
ModuleEngine (Modules.gs)   validasi field, CRUD, arsip, transisi status, lookup
   ▼
Db (Db.gs)              baca/tulis berdasarkan nama header, LockService, ID unik
   ▼
Google Sheets (master database)          AuditLog.gs → AUDIT_LOG / ERROR_LOG / SYNC_LOG
```

Setiap file `.gs` adalah satu modul dengan pola `var NamaModul = (function () { … return {…}; })();`.
Apps Script memuat semua file ke satu ruang global dengan urutan yang tidak dijamin. Karena itu modul
**tidak boleh memanggil modul lain di tingkat atas file**; panggilan lintas modul hanya boleh di dalam fungsi.

## Menambah modul data baru (contoh: Kendaraan)

1. **Buat `src/Vehicle.gs`** berisi definisi modul:
   ```js
   var Vehicle = (function () {
     function def() {
       return {
         label: 'Kendaraan', sheet: 'GA_VEHICLE', idField: 'VEHICLE_ID', prefix: 'GA-VHC',
         perm: 'vehicle', titleField: 'PLATE_NO',
         fields: [
           { name: 'PLATE_NO', label: 'Nomor Polisi', type: 'text', required: true, max: 15 },
           { name: 'OUTLET_ID', label: 'Lokasi', type: 'select', source: 'outlet', required: true },
           { name: 'TAX_DUE', label: 'Jatuh Tempo Pajak', type: 'date' },
           { name: 'PHOTO', label: 'Foto', type: 'image' }
         ],
         listColumns: ['VEHICLE_ID', 'PLATE_NO', 'OUTLET_ID', 'TAX_DUE'],
         filters: ['OUTLET_ID'],
         beforeSave: function (ctx, rec, old) { /* validasi bisnis tambahan, lempar AppError bila salah */ }
       };
     }
     return { def: def };
   })();
   ```
   Tipe field: `text, textarea, number, currency, date, select, file, image, quotes, email, phone`.
   Hook opsional: `beforeSave, afterSave, canEdit, canArchive, afterArchive, beforeStatus, afterStatus, detail`.
   Status bertahap: `statusField`, `initialStatus`, `transitions`, `editableStatuses`.
   Persetujuan: `approval: { amountField, submitStatuses, … }` (lihat `Maintenance.gs`).
2. **Daftarkan** di `ModuleEngine.defs()` (`Modules.gs`): `VEHICLE: Vehicle.def(),`.
3. **Hak akses**: tambahkan `{ key: 'vehicle', label: 'Kendaraan' }` ke `MODULES` di `Permissions.gs`.
   Default role otomatis mengikuti aturan di `defaults()` (GA penuh, role lain lihat + ekspor).
4. **Urutan sheet**: tambahkan `'GA_VEHICLE'` ke `SHEET_ORDER` dan keterangan ke `SHEET_INFO` (`Schema.gs`).
5. **Menu**: tambahkan ke `NAV` di `Scripts.html`:
   `{ page: 'module:VEHICLE', label: 'Kendaraan', icon: 'truck', perm: 'vehicle.view' }`.
   Daftar, filter, pencarian, form, detail, arsip, dan ekspor Excel langsung tersedia dari mesin generik.
6. **Tes**: tambahkan skenario di `tests/backend.test.js`, lalu jalankan `node tests/backend.test.js`.
7. **Deploy**: `clasp push`, jalankan `setupDatabase()` (membuat sheet/kolom baru tanpa menyentuh data lama),
   lalu **Deploy → Manage deployments → Edit → New version**.
8. **Dokumentasi**: `node tools/gen_schema_doc.js` memperbarui `docs/STRUKTUR_DATABASE.md`.

## Menambah kolom pada modul yang sudah ada

Tambahkan field di definisi modul, lalu jalankan `setupDatabase()`. Kolom baru ditambahkan di ujung kanan sheet.
Karena data dibaca berdasarkan nama header, urutan kolom di sheet boleh berubah tanpa merusak data.
**Jangan mengganti nama header** yang sudah berisi data.

## Menambah aksi API

Tambahkan entri di `API_ACTIONS` (`Code.gs`):
```js
'vehicle.renewTax': { fn: function (c, p) { return Vehicle.renewTax(c, p); } },
```
Di dalam fungsi, **wajib** memanggil `Permissions.require(ctx, 'vehicle.update')` sebelum melakukan apa pun,
dan bungkus penulisan dengan `Db.withLock(function () { … })`. Lempar `new AppError(pesan, 'KODE')` untuk kesalahan
yang dapat dipahami pengguna. Kesalahan lain otomatis tercatat di ERROR_LOG dengan kode untuk pengguna.

## Aturan yang harus dijaga

- Hak akses diperiksa di server untuk setiap aksi. Hak lihat tidak berarti hak ubah.
- Identitas data selalu kolom ID (`Db.nextId` di dalam lock), bukan nomor baris.
- Tidak ada hapus permanen: gunakan arsip.
- Password hanya disimpan sebagai hash (`Auth.hashPassword`).
- Data contoh hanya ada di `tests/`; jangan memasukkan data dummy ke master database.
