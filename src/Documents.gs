/**
 * Documents.gs : penyimpanan foto & dokumen di Google Drive (GA_DOCUMENTS).
 * File tidak dibagikan publik. Browser mengunduh melalui doc.get yang memeriksa hak akses modul.
 */
var Documents = (function () {
  var IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  var DOC_TYPES = IMAGE_TYPES.concat([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ]);

  function folder(moduleKey) {
    var id = Settings.get('DRIVE_FOLDER_ID');
    if (!id) throw new AppError('Folder penyimpanan dokumen belum dikonfigurasi. Jalankan setupDatabase().', 'DB_SETUP');
    var root = DriveApp.getFolderById(id);
    var it = root.getFoldersByName(moduleKey);
    return it.hasNext() ? it.next() : root.createFolder(moduleKey);
  }

  /** Validasi tipe & ukuran file tanpa menyimpan (dipanggil sebelum data ditulis). */
  function validate(field, files) {
    if (!files || !files.length) return [];
    var allowed = field.type === 'image' ? IMAGE_TYPES : DOC_TYPES;
    var maxBytes = CONFIG.MAX_UPLOAD_MB * 1024 * 1024;
    if (files.length > 10) throw new AppError('Maksimal 10 file per kolom.', 'VALIDATION');
    return files.map(function (f) {
      var mime = Util.str(f.mimeType).toLowerCase();
      if (allowed.indexOf(mime) === -1) throw new AppError('Tipe file "' + f.name + '" tidak diizinkan untuk ' + field.label + '.', 'VALIDATION');
      var bytes = Utilities.base64Decode(String(f.data || ''));
      if (!bytes.length) throw new AppError('File "' + f.name + '" kosong.', 'VALIDATION');
      if (bytes.length > maxBytes) throw new AppError('Ukuran file "' + f.name + '" melebihi ' + CONFIG.MAX_UPLOAD_MB + ' MB.', 'VALIDATION');
      var name = Util.str(f.name).replace(/[\\/:*?"<>|]/g, '_').slice(0, 150) || 'file';
      return { bytes: bytes, name: name, mime: mime, size: bytes.length };
    });
  }

  function saveFiles(ctx, d, refId, field, files) {
    var blobs = validate(field, files).map(function (b) {
      b.blob = Utilities.newBlob(b.bytes, b.mime, refId + '_' + field.name + '_' + b.name);
      return b;
    });
    var dir = folder(d.key);
    var saved = blobs.map(function (b) { return { file: dir.createFile(b.blob), b: b }; });
    return Db.withLock(function () {
      return saved.map(function (s) {
        var docId = Db.nextId('GA_DOCUMENTS', 'DOC_ID', 'GA-DOC');
        Db.insert('GA_DOCUMENTS', {
          DOC_ID: docId, MODULE: d.key, REF_ID: refId, FIELD: field.name, FILE_NAME: s.b.name, MIME_TYPE: s.b.mime,
          SIZE_BYTES: s.b.size, DRIVE_FILE_ID: s.file.getId(), UPLOADED_AT: Util.now(), UPLOADED_BY: ctx.user.USER_ID, IS_ARCHIVED: false
        });
        AuditLog.write(ctx, 'UPLOAD_DOCUMENT', d.perm, refId, s.b.name + ' (' + docId + ')');
        return docId;
      });
    });
  }

  function archiveDocs(ctx, d, refId, docIds) {
    Db.withLock(function () {
      docIds.forEach(function (id) {
        var doc = Db.findBy('GA_DOCUMENTS', 'DOC_ID', id);
        if (doc && doc.REF_ID === refId) {
          Db.updateById('GA_DOCUMENTS', 'DOC_ID', id, { IS_ARCHIVED: true });
          AuditLog.write(ctx, 'ARCHIVE_DOCUMENT', d.perm, refId, doc.FILE_NAME + ' (' + id + ')');
        }
      });
    });
  }

  function listFor(d, rec) {
    return Db.rows('GA_DOCUMENTS').filter(function (r) {
      return r.REF_ID === rec[d.idField] && !Util.bool(r.IS_ARCHIVED);
    }).map(function (r) {
      return { DOC_ID: r.DOC_ID, FIELD: r.FIELD, FILE_NAME: r.FILE_NAME, MIME_TYPE: r.MIME_TYPE, SIZE_BYTES: r.SIZE_BYTES, UPLOADED_AT: r.UPLOADED_AT };
    });
  }

  /** Mengunduh dokumen (base64) setelah memeriksa hak lihat modul pemilik dokumen. */
  function get(ctx, p) {
    var doc = Db.findBy('GA_DOCUMENTS', 'DOC_ID', Util.str(p.docId));
    if (!doc || Util.bool(doc.IS_ARCHIVED)) throw new AppError('Dokumen tidak ditemukan.', 'NOT_FOUND');
    var permKey;
    if (doc.MODULE === 'ASSET_MUTATION') permKey = 'asset';
    else permKey = ModuleEngine.def(doc.MODULE).perm;
    Permissions.require(ctx, permKey + '.view');
    var blob = DriveApp.getFileById(doc.DRIVE_FILE_ID).getBlob();
    return { name: doc.FILE_NAME, mimeType: doc.MIME_TYPE, data: Utilities.base64Encode(blob.getBytes()) };
  }

  /** Menyimpan file untuk entitas non-modul (mis. mutasi aset). */
  function saveFor(ctx, moduleKey, perm, refId, label, files) {
    return saveFiles(ctx, { key: moduleKey, perm: perm }, refId, { name: 'DOCUMENTS', label: label, type: 'file' }, files);
  }

  return { validate: validate, saveFiles: saveFiles, archiveDocs: archiveDocs, listFor: listFor, get: get, saveFor: saveFor };
})();
