/**
 * Google Drive: OAuth (Google Identity Services) + REST v3.
 * Scope drive.file — aplikasi hanya bisa mengakses file/folder buatannya sendiri.
 */

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
// Scope penuh diperlukan agar bisa menulis ke folder yang sudah ada (bukan buatan app).
// drive.file hanya mengizinkan file/folder yang dibuat aplikasi sendiri.
const SCOPE = 'https://www.googleapis.com/auth/drive';
const FOLDER_KEY = 'drivecam.drive.folder.v1';
const ONCE_KEY = 'drivecam.drive.once';
const SCOPE_KEY = 'drivecam.drive.scope';
const SCOPE_VERSION = 'drive-v2';

const FILE_FIELDS =
  'id,name,mimeType,size,createdTime,modifiedTime,description,appProperties,thumbnailLink,' +
  'webViewLink,webContentLink,imageMediaMetadata(width,height,location),permissions(id,type,role)';

const listeners = new Set();

let clientId = '';
let folderName = 'DriveCam';
let targetFolderId = '';
let folderMeta = null;
let accessToken = null;
let expiresAt = 0;
let status = 'off';
let folderId = '';
let gisPromise = null;
let client = null;
let tokenPromise = null;
let pendingToken = null;
let folderPromise = null;

function emit() {
  const snapshot = { status, connected: status === 'on', folderId };
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch (err) {
      console.warn(err);
    }
  }
}

function setStatus(next) {
  if (status === next) return;
  status = next;
  emit();
}

function oauthError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function loadStoredFolder() {
  if (targetFolderId) {
    folderId = targetFolderId;
    return;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(FOLDER_KEY) || 'null');
    if (saved && saved.name === folderName && saved.id) {
      folderId = saved.id;
      return;
    }
  } catch {}
  folderId = '';
}

function saveFolder(id) {
  folderId = id;
  try {
    localStorage.setItem(FOLDER_KEY, JSON.stringify({ name: folderName, id }));
  } catch {}
}

function clearFolder() {
  folderId = '';
  folderPromise = null;
  folderMeta = null;
  try {
    localStorage.removeItem(FOLDER_KEY);
  } catch {}
}

function waitForGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const started = Date.now();
    const script = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
    let settled = false;
    const done = (err) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      if (err) reject(err);
      else resolve();
    };
    const check = () => {
      if (window.google?.accounts?.oauth2) done();
      else if (Date.now() - started > 12000) {
        done(oauthError('GIS_TIMEOUT', 'Google Identity Services gagal dimuat. Periksa koneksi internet.'));
      }
    };
    const timer = setInterval(check, 120);
    script?.addEventListener('load', check);
    script?.addEventListener('error', () => done(oauthError('GIS_ERROR', 'Gagal memuat skrip Google.')));
    check();
  });
  return gisPromise;
}

function ensureClient() {
  if (client) return client;
  client = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPE,
    ux_mode: 'popup',
    include_granted_scopes: true,
    callback: (resp) => {
      const pending = pendingToken;
      pendingToken = null;
      if (!pending) return;
      if (resp?.error) {
        pending.reject(oauthError(resp.error, resp.error_description || friendlyOauth(resp.error)));
        return;
      }
      accessToken = resp.access_token;
      const expires = Number(resp.expires_in || 3600);
      expiresAt = Date.now() + Math.max(60, expires - 90) * 1000;
      pending.resolve(accessToken);
    },
    error_callback: (err) => {
      const pending = pendingToken;
      pendingToken = null;
      if (!pending) return;
      const code = err?.type || 'oauth_error';
      pending.reject(oauthError(code, friendlyOauth(code)));
    },
  });
  return client;
}

function friendlyOauth(code) {
  if (code === 'popup_closed') return 'Jendela izin ditutup. Coba hubungkan lagi.';
  if (code === 'access_denied') return 'Akses Google Drive ditolak.';
  if (code === 'popup_failed_to_open') return 'Popup diblokir browser. Izinkan popup lalu coba lagi.';
  return 'Gagal terhubung ke Google. Coba lagi.';
}

function requestToken(interactive) {
  if (pendingToken) return pendingToken.promise;
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  pendingToken = { resolve, reject, promise };
  try {
    ensureClient().requestAccessToken({ prompt: interactive ? 'consent' : '' });
  } catch (err) {
    pendingToken = null;
    reject(err);
  }
  return promise;
}

async function ensureToken(interactive = false) {
  if (accessToken && Date.now() < expiresAt) return accessToken;
  if (!clientId) throw oauthError('CLIENT_ID_MISSING', 'OAuth Client ID belum diisi.');
  if (!interactive && !settingsConnectedOnce()) {
    throw oauthError('AUTH_REQUIRED', 'Hubungkan Google Drive dulu.');
  }
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    try {
      await waitForGis();
      const token = await requestToken(interactive);
      setStatus('on');
      if (!interactive) {
        try {
          await ensureFolder();
        } catch (err) {
          console.warn('DriveCam: folder Drive belum siap', err);
        }
      }
      return token;
    } catch (err) {
      accessToken = null;
      setStatus(interactive ? 'error' : 'off');
      if (err.code === 'AUTH_REQUIRED' || err.code === 'popup_closed' || err.code === 'access_denied') throw err;
      if (!interactive) throw oauthError('AUTH_REQUIRED', 'Sesi Google Drive berakhir. Hubungkan ulang.');
      throw err;
    } finally {
      tokenPromise = null;
    }
  })();
  return tokenPromise;
}

function settingsConnectedOnce() {
  try {
    return localStorage.getItem(ONCE_KEY) === '1' && localStorage.getItem(SCOPE_KEY) === SCOPE_VERSION;
  } catch {
    return false;
  }
}

function markConnectedOnce(value) {
  try {
    if (value) {
      localStorage.setItem(ONCE_KEY, '1');
      localStorage.setItem(SCOPE_KEY, SCOPE_VERSION);
    } else {
      localStorage.removeItem(ONCE_KEY);
      localStorage.removeItem(SCOPE_KEY);
    }
  } catch {}
}

async function parseError(res) {
  let message = `Google Drive error (${res.status})`;
  let code = res.status;
  try {
    const body = await res.json();
    if (body?.error?.message) message = body.error.message;
    if (body?.error?.status) code = body.error.status;
  } catch {}
  if (res.status === 403 && /has not been used|disabled/i.test(message)) {
    message = 'Google Drive API belum diaktifkan di project Google Cloud-mu.';
  }
  const err = new Error(message);
  err.code = code;
  err.status = res.status;
  return err;
}

async function authFetch(url, options = {}, retry = true) {
  const token = await ensureToken(false);
  const res = await fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
  });
  if (res.status === 401 && retry) {
    accessToken = null;
    expiresAt = 0;
    return authFetch(url, options, false);
  }
  return res;
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await authFetch(API + path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return null;
  return res.json();
}

function escapeQuery(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeProperties(properties) {
  const out = {};
  for (const [key, value] of Object.entries(properties || {})) {
    if (value == null || value === '') continue;
    const cleanKey = String(key).replace(/[^\w-]/g, '').slice(0, 120);
    if (!cleanKey) continue;
    out[cleanKey] = String(value).slice(0, 120);
  }
  return out;
}

async function ensureFolder() {
  if (targetFolderId) {
    const FOLDER_MIME = 'application/vnd.google-apps.folder';
    if (folderId !== targetFolderId) {
      folderId = targetFolderId;
      folderMeta = null;
    }
    if (!folderMeta) {
      try {
        folderMeta = await api(`/files/${encodeURIComponent(targetFolderId)}?fields=id,name,mimeType`);
      } catch (err) {
        folderMeta = null;
        if (err.status === 404) {
          throw oauthError(
            'FOLDER_NOT_FOUND',
            'Folder Drive tujuan tidak ditemukan atau belum dibagikan ke akun Google yang dipakai. Pastikan folder dibagikan dengan akses Editor.',
          );
        }
        throw err;
      }
      if (folderMeta?.mimeType && folderMeta.mimeType !== FOLDER_MIME) {
        folderMeta = null;
        throw oauthError('NOT_A_FOLDER', 'ID tujuan bukan sebuah folder Google Drive.');
      }
    }
    return targetFolderId;
  }
  if (!folderId) loadStoredFolder();
  if (folderId) return folderId;
  const q = `name='${escapeQuery(folderName)}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`;
  const data = await api(
    `/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name)')}&pageSize=10&spaces=drive`,
  );
  if (data?.files?.length) {
    saveFolder(data.files[0].id);
    folderMeta = { id: data.files[0].id, name: data.files[0].name };
    return folderId;
  }
  const created = await api(`/files?fields=${encodeURIComponent('id,name')}`, {
    method: 'POST',
    body: { name: folderName, mimeType: 'application/vnd.google-apps.folder', parents: ['root'] },
  });
  saveFolder(created.id);
  folderMeta = { id: created.id, name: created.name || folderName };
  return folderId;
}

function buildMultipart(metadata, blob) {
  const boundary = `drivecam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: ${metadata.mimeType || 'image/jpeg'}\r\n\r\n`,
    blob,
    `\r\n--${boundary}--`,
  ]);
  return { body, contentType: `multipart/related; boundary=${boundary}` };
}

async function upload(blob, { name, description = '', properties = {}, mimeType = 'image/jpeg' } = {}) {
  const folder = await ensureFolder();
  const metadata = {
    name,
    mimeType,
    parents: [folder],
    description: String(description || '').slice(0, 900),
    appProperties: sanitizeProperties(properties),
  };

  const send = async () => {
    const { body, contentType } = buildMultipart(metadata, blob);
    return authFetch(`${UPLOAD}?uploadType=multipart&fields=${encodeURIComponent(FILE_FIELDS)}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
    });
  };

  let res = await send();
  if (res.status === 404 && !targetFolderId) {
    // Folder mungkin dihapus / dipindah. Buat ulang lalu coba sekali lagi.
    clearFolder();
    const fresh = await ensureFolder();
    metadata.parents = [fresh];
    res = await send();
  }
  if (!res.ok) throw await parseError(res);
  return res.json();
}

function thumbUrl(file, size = 480) {
  const link = file?.thumbnailLink;
  if (!link) return '';
  return link.replace(/=s\d+(-[a-z0-9]+)?$/i, `=s${size}`);
}

function permissionPublic(file) {
  return (file?.permissions || []).find((p) => p.type === 'anyone');
}

export const Drive = {
  get status() {
    return status;
  },
  get connected() {
    return status === 'on' && Boolean(accessToken);
  },
  get folderId() {
    return folderId;
  },
  get targetFolderId() {
    return targetFolderId;
  },
  get folderLabel() {
    return folderMeta?.name || (targetFolderId ? 'Folder tujuan' : folderName);
  },
  get clientId() {
    return clientId;
  },
  get folderUrl() {
    const id = targetFolderId || folderId;
    return id ? `https://drive.google.com/drive/folders/${id}` : '';
  },

  subscribe(fn) {
    listeners.add(fn);
    fn({ status, connected: status === 'on', folderId });
    return () => listeners.delete(fn);
  },

  configure({ clientId: id, folderName: name, targetFolderId: nextTarget }) {
    const nextId = (id || '').trim();
    const nextTargetId = (nextTarget || '').trim();
    const targetChanged = nextTargetId !== targetFolderId;
    if (nextId !== clientId) {
      client = null;
      accessToken = null;
      expiresAt = 0;
      tokenPromise = null;
      if (status === 'on') setStatus('off');
    }
    clientId = nextId;
    if (name && name !== folderName) {
      folderName = name.trim() || 'DriveCam';
      if (!nextTargetId) clearFolder();
    }
    if (targetChanged) {
      targetFolderId = nextTargetId;
      folderMeta = null;
      folderId = targetFolderId;
      folderPromise = null;
    }
    if (!folderId) loadStoredFolder();
  },

  async connect() {
    if (!clientId) throw oauthError('CLIENT_ID_MISSING', 'Isi OAuth Client ID terlebih dahulu.');
    setStatus('connecting');
    try {
      await waitForGis();
      await requestToken(true);
      markConnectedOnce(true);
      setStatus('on');
      await ensureFolder();
      emit();
      return true;
    } catch (err) {
      setStatus('error');
      throw err;
    }
  },

  async restore() {
    if (!clientId || !settingsConnectedOnce()) return false;
    try {
      if (await ensureToken(false)) {
        setStatus('on');
        await ensureFolder();
        emit();
        return true;
      }
    } catch (err) {
      if (err.code !== 'AUTH_REQUIRED') console.warn('DriveCam: restore Drive gagal', err);
      setStatus('off');
    }
    return false;
  },

  disconnect() {
    const token = accessToken;
    accessToken = null;
    expiresAt = 0;
    setStatus('off');
    markConnectedOnce(false);
    if (token && window.google?.accounts?.oauth2) {
      try {
        google.accounts.oauth2.revoke(token, () => {});
      } catch {}
    }
    clearFolder();
  },

  async ensureFolder() {
    return ensureFolder();
  },

  upload,

  async list({ pageToken = '', pageSize = 60 } = {}) {
    const folder = await ensureFolder();
    const q = `'${escapeQuery(folder)}' in parents and trashed=false and mimeType contains 'image/'`;
    const params = new URLSearchParams({
      q,
      fields: `nextPageToken,files(${FILE_FIELDS})`,
      orderBy: 'createdTime desc',
      pageSize: String(pageSize),
      spaces: 'drive',
    });
    if (pageToken) params.set('pageToken', pageToken);
    return api(`/files?${params.toString()}`);
  },

  async listPosted() {
    const all = [];
    let pageToken = '';
    let guard = 0;
    do {
      const page = await this.list({ pageToken, pageSize: 100 });
      all.push(...(page.files || []).filter((file) => file.appProperties?.posted === 'true'));
      pageToken = page.nextPageToken || '';
      guard += 1;
    } while (pageToken && guard < 5);
    return all;
  },

  async getFile(id) {
    return api(`/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(FILE_FIELDS)}`);
  },

  async patch(id, body) {
    return api(`/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(FILE_FIELDS)}`, {
      method: 'PATCH',
      body,
    });
  },

  async remove(id) {
    const res = await authFetch(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw await parseError(res);
    return true;
  },

  async media(id) {
    const res = await authFetch(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    if (!res.ok) throw await parseError(res);
    return res.blob();
  },

  async makePublic(id) {
    return api(`/files/${encodeURIComponent(id)}/permissions?fields=id`, {
      method: 'POST',
      body: { role: 'reader', type: 'anyone' },
    });
  },

  async removePublic(id, permissionId) {
    if (!permissionId) return;
    const res = await authFetch(
      `${API}/files/${encodeURIComponent(id)}/permissions/${encodeURIComponent(permissionId)}`,
      { method: 'DELETE' },
    );
    if (!res.ok && res.status !== 404) throw await parseError(res);
  },

  thumbUrl,
  permissionPublic,
};

/* Dipakai app untuk mengecek sesi tersimpan tanpa memicu popup. */
export function hasSavedDriveSession() {
  return settingsConnectedOnce();
}
