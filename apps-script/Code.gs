/**
 * DriveCam — Google Apps Script Web App (tanpa OAuth Client ID)
 * ============================================================
 *
 * Cara pakai (sekali saja):
 *   1. Buka https://script.google.com → New project.
 *   2. Hapus isi Code.gs, tempel seluruh file ini.
 *   3. Deploy → New deployment → pilih "Web app".
 *        - Execute as        : Me
 *        - Who has access    : Anyone
 *   4. Copy URL yang berakhiran /exec, tempel di DriveCam → Pengaturan
 *      → "URL Web App Apps Script" → Simpan & tes.
 *
 * Skrip ini hanya menyimpan foto ke folder Drive tujuan. Tidak ada
 * Client ID / OAuth yang perlu dibuat. Semua foto diunggah oleh akun
 * Google yang men-deploy skrip ini.
 *
 * Folder tujuan default ada di DEFAULT_FOLDER_ID. Kalau dikosongkan,
 * skrip membuat folder "DriveCam" di root Drive akun deployment.
 *
 * Catatan privasi: SHARE_PUBLIC = true membuat setiap foto yang diunggah
 * bisa dibuka lewat link (anyone with the link, read-only). Ini yang
 * membuat thumbnail + feed tampil di browser. Ubah ke false kalau tidak
 * ingin foto dibagikan lewat link.
 */

var DEFAULT_FOLDER_ID = '1pkgDHdepdneg7JKLPuUw23F71WbQGbyd';
var FALLBACK_FOLDER_NAME = 'DriveCam';
var META_NAME = '_drivecam-meta.json';
var SHARE_PUBLIC = true;
var MAX_META_ENTRIES = 3000;
var META_VERSION = 1;

/* ------------------------------------------------------------------ */
/* Entry points                                                       */
/* ------------------------------------------------------------------ */

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json({ ok: false, error: 'Payload bukan JSON yang valid.' });
  }

  var action = String((req && req.action) || '');
  try {
    switch (action) {
      case 'ping':
        return json(ping(req));
      case 'upload':
        return json(uploadFile(req));
      case 'list':
        return json(listFiles(req));
      case 'get':
        return json(getFile(req));
      case 'patch':
        return json(patchFile(req));
      case 'remove':
        return json(removeFile(req));
      case 'media':
        return json(mediaFile(req));
      case 'makePublic':
        return json(setPublic(req, true));
      case 'removePublic':
        return json(setPublic(req, false));
      case 'publishAll':
        return json(publishAll(req));
      default:
        return json({ ok: false, error: 'Action tidak dikenal: ' + (action || '(kosong)') });
    }
  } catch (err) {
    return json({ ok: false, error: (err && err.message) ? err.message : String(err) });
  }
}

function doGet(e) {
  var params = (e && e.parameter) || {};
  var body = {
    ok: true,
    app: 'DriveCam',
    version: META_VERSION,
    hint: 'Web App DriveCam aktif. Upload memakai POST.',
  };
  // JSONP dipakai untuk cek cepat dari browser tanpa CORS.
  if (params.callback) {
    return ContentService
      .createTextOutput(params.callback + '(' + JSON.stringify(body) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return json(body);
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* Folder & metadata                                                  */
/* ------------------------------------------------------------------ */

function resolveFolder(req) {
  var wanted = String((req && req.folderId) || DEFAULT_FOLDER_ID || '').trim();
  if (wanted) {
    try {
      return DriveApp.getFolderById(wanted);
    } catch (err) {
      throw new Error(
        'Folder Drive tujuan tidak ditemukan atau belum dibagikan ke akun yang men-deploy skrip. ' +
        'Pastikan folder ' + wanted + ' bisa diakses (Editor) oleh akun Google deployment.'
      );
    }
  }
  var found = DriveApp.getFoldersByName(FALLBACK_FOLDER_NAME);
  if (found.hasNext()) return found.next();
  return DriveApp.createFolder(FALLBACK_FOLDER_NAME);
}

function readMeta(folder) {
  try {
    var files = folder.getFilesByName(META_NAME);
    if (!files.hasNext()) return {};
    var text = files.next().getBlob().getDataAsString();
    var data = JSON.parse(text || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return data;
  } catch (err) {
    return {};
  }
}

function writeMeta(folder, meta) {
  var text = JSON.stringify(meta);
  var files = folder.getFilesByName(META_NAME);
  if (files.hasNext()) {
    files.next().setContent(text);
  } else {
    folder.createFile(META_NAME, text, MimeType.PLAIN_TEXT);
  }
}

function pruneMeta(meta) {
  var ids = Object.keys(meta);
  if (ids.length <= MAX_META_ENTRIES) return;
  ids.sort(function (a, b) {
    return (Number(meta[a] && meta[a].savedAt) || 0) - (Number(meta[b] && meta[b].savedAt) || 0);
  });
  var remove = ids.length - MAX_META_ENTRIES;
  for (var i = 0; i < remove; i += 1) delete meta[ids[i]];
}

function safeDescription(file) {
  try {
    return file.getDescription() || '';
  } catch (err) {
    return '';
  }
}

function fileObject(file, entry) {
  var props = entry || {};
  var access = file.getSharingAccess();
  var anyone =
    access === DriveApp.Access.ANYONE ||
    access === DriveApp.Access.ANYONE_WITH_LINK;
  var created = file.getDateCreated();
  var updated = file.getLastUpdated();
  var description = safeDescription(file);
  var width = Number(props.w || props.width || 0) || 0;
  var height = Number(props.h || props.height || 0) || 0;
  var posted = props.posted === true || props.posted === 'true';

  return {
    id: file.getId(),
    name: file.getName(),
    mimeType: file.getMimeType(),
    size: String(file.getSize()),
    createdTime: created.toISOString(),
    modifiedTime: updated.toISOString(),
    description: description,
    appProperties: {
      takenAt: props.takenAt || created.toISOString(),
      filter: props.filter || '',
      place: props.place || '',
      coords: props.coords || '',
      kind: props.kind || 'photo',
      posted: posted ? 'true' : 'false',
      caption: props.caption || description || '',
      width: width ? String(width) : '',
      height: height ? String(height) : '',
    },
    thumbnailLink: 'https://lh3.googleusercontent.com/d/' + file.getId() + '=s640',
    webViewLink: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    webContentLink: 'https://drive.google.com/uc?export=download&id=' + file.getId(),
    imageMediaMetadata: (width && height) ? { width: width, height: height } : {},
    permissions: anyone
      ? [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }]
      : [],
  };
}

/* ------------------------------------------------------------------ */
/* Actions                                                            */
/* ------------------------------------------------------------------ */

function ping(req) {
  var folder = resolveFolder(req);
  return {
    ok: true,
    folder: { id: folder.getId(), name: folder.getName() },
    publicUploads: SHARE_PUBLIC,
    version: META_VERSION,
  };
}

function uploadFile(req) {
  var folder = resolveFolder(req);
  var raw = String(req.data || '');
  if (!raw) throw new Error('Data foto kosong.');

  var name = String(req.name || ('DriveCam_' + new Date().getTime() + '.jpg')).slice(0, 180);
  var mimeType = String(req.mimeType || 'image/jpeg');
  var bytes;
  try {
    bytes = Utilities.base64Decode(raw);
  } catch (err) {
    throw new Error('Data base64 foto tidak valid.');
  }

  var blob = Utilities.newBlob(bytes, mimeType, name);
  var props = req.properties || {};
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  var file;
  var entry;

  try {
    file = folder.createFile(blob);

    var desc = String(req.description || props.caption || '').slice(0, 900);
    if (desc) {
      try { file.setDescription(desc); } catch (err) {}
    }

    if (SHARE_PUBLIC) {
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (err) {}
    }

    entry = {
      takenAt: props.takenAt || new Date().toISOString(),
      filter: props.filter || '',
      place: props.place || '',
      coords: props.coords || '',
      kind: props.kind || 'photo',
      posted: props.posted === 'true' || props.posted === true,
      caption: desc || props.caption || '',
      w: props.width || props.w || '',
      h: props.height || props.h || '',
      savedAt: Date.now(),
    };

    try {
      var meta = readMeta(folder);
      meta[file.getId()] = entry;
      pruneMeta(meta);
      writeMeta(folder, meta);
    } catch (err) {
      // Foto sudah tersimpan; metadata tambahan bersifat opsional.
    }
  } finally {
    lock.releaseLock();
  }

  return { ok: true, file: fileObject(file, entry) };
}

function listFiles(req) {
  var folder = resolveFolder(req);
  var meta = readMeta(folder);
  var pageSize = Math.min(200, Math.max(1, parseInt(req.pageSize, 10) || 60));
  var offset = Math.max(0, parseInt(req.pageToken, 10) || 0);

  var files = folder.getFiles();
  var items = [];
  while (files.hasNext()) {
    var file = files.next();
    if (file.getName() === META_NAME) continue;
    if (!/^image\//.test(file.getMimeType())) continue;
    items.push({ file: file, created: file.getDateCreated().getTime() });
  }
  items.sort(function (a, b) { return b.created - a.created; });

  var slice = items.slice(offset, offset + pageSize);
  var out = slice.map(function (item) {
    return fileObject(item.file, meta[item.file.getId()]);
  });
  var next = offset + slice.length;

  return {
    ok: true,
    files: out,
    nextPageToken: next < items.length ? String(next) : '',
    total: items.length,
  };
}

function fileInFolder(folder, id) {
  var file;
  try {
    file = DriveApp.getFileById(id);
  } catch (err) {
    throw new Error('File tidak ditemukan.');
  }
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === folder.getId()) return file;
  }
  // Kalau file sudah dipindah tapi masih tercatat di metadata, izinkan.
  var meta = readMeta(folder);
  if (meta[id]) return file;
  throw new Error('File bukan bagian dari folder DriveCam ini.');
}

function getFile(req) {
  var folder = resolveFolder(req);
  var id = String(req.id || '');
  if (!id) throw new Error('ID file kosong.');
  var file = fileInFolder(folder, id);
  var meta = readMeta(folder);
  return { ok: true, file: fileObject(file, meta[id]) };
}

function patchFile(req) {
  var folder = resolveFolder(req);
  var id = String(req.id || '');
  if (!id) throw new Error('ID file kosong.');
  var body = req.body || {};
  var props = body.appProperties || {};
  var file = fileInFolder(folder, id);
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  var entry;

  try {
    var meta = readMeta(folder);
    entry = meta[id] || { savedAt: Date.now() };

    ['takenAt', 'filter', 'place', 'coords', 'kind', 'caption'].forEach(function (key) {
      if (props[key] != null) entry[key] = String(props[key]).slice(0, 900);
    });
    if (props.posted != null) {
      entry.posted = props.posted === 'true' || props.posted === true;
    }
    if (body.description != null) {
      var desc = String(body.description).slice(0, 900);
      try { file.setDescription(desc); } catch (err) {}
      entry.caption = desc;
    }
    entry.savedAt = Date.now();
    meta[id] = entry;

    try {
      pruneMeta(meta);
      writeMeta(folder, meta);
    } catch (err) {}
  } finally {
    lock.releaseLock();
  }

  return { ok: true, file: fileObject(file, entry) };
}

function removeFile(req) {
  var folder = resolveFolder(req);
  var id = String(req.id || '');
  if (!id) throw new Error('ID file kosong.');

  try {
    fileInFolder(folder, id).setTrashed(true);
  } catch (err) {
    if (/tidak ditemukan|bukan bagian/i.test(err.message || '')) {
      // File mungkin sudah tidak ada; anggap berhasil.
    } else {
      throw err;
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var meta = readMeta(folder);
    if (meta[id]) {
      delete meta[id];
      try { writeMeta(folder, meta); } catch (err) {}
    }
  } finally {
    lock.releaseLock();
  }

  return { ok: true };
}

function mediaFile(req) {
  var folder = resolveFolder(req);
  var id = String(req.id || '');
  if (!id) throw new Error('ID file kosong.');
  var blob = fileInFolder(folder, id).getBlob();
  return {
    ok: true,
    mimeType: blob.getContentType() || 'image/jpeg',
    data: Utilities.base64Encode(blob.getBytes()),
  };
}

function setPublic(req, on) {
  var folder = resolveFolder(req);
  var id = String(req.id || '');
  if (!id) throw new Error('ID file kosong.');
  var file = fileInFolder(folder, id);

  if (on) {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } else {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  }

  return { ok: true, id: id, public: !!on };
}

function publishAll(req) {
  var folder = resolveFolder(req);
  var files = folder.getFiles();
  var published = 0;
  var failed = 0;

  while (files.hasNext()) {
    var file = files.next();
    if (file.getName() === META_NAME) continue;
    if (!/^image\//.test(file.getMimeType())) continue;
    try {
      var access = file.getSharingAccess();
      if (access === DriveApp.Access.ANYONE || access === DriveApp.Access.ANYONE_WITH_LINK) {
        published += 1;
        continue;
      }
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      published += 1;
    } catch (err) {
      failed += 1;
    }
  }

  return { ok: true, published: published, failed: failed };
}
