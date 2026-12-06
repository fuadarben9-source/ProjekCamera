/**
 * Google Drive: dua mode.
 * 1. Apps Script Web App (utama) — upload otomatis tanpa OAuth Client ID.
 * 2. OAuth Google Identity Services + REST v3 (opsional / lanjutan).
 *
 * Mode Apps Script mengirim foto sebagai base64 ke Web App milik pengguna
 * (lihat apps-script/Code.gs). Skrip itulah yang menulis ke folder Drive
 * tujuan, jadi browser tidak perlu Client ID sama sekali.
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
let scriptUrl = '';
let scriptFolderLabel = '';
let folderName = 'DriveCam';
let targetFolderId = '';
let folderMeta = null;
let accessToken = null;
let expiresAt = 0;
let status = 'off';
let lastError = '';
let folderId = '';
let gisPromise = null;
let client = null;
let tokenPromise = null;
let pendingToken = null;
let folderPromise = null;

function emit() {
  const snapshot = { status, connected: Drive.connected, folderId, mode: Drive.mode };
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

function normalizeScriptUrl(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    if (!/^https?:$/.test(url.protocol)) return '';
    return url.toString();
  } catch {
    return '';
  }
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

function applyPing(info) {
  if (info?.folder?.id) {
    folderId = info.folder.id;
    folderMeta = { id: info.folder.id, name: info.folder.name || '' };
    scriptFolderLabel = info.folder.name || '';
  }
}

/* ------------------------------------------------------------------ */
/* Apps Script Web App                                                */
/* ------------------------------------------------------------------ */

async function scriptCall(action, payload = {}, { timeout = 60000 } = {}) {
  if (!scriptUrl) {
    throw oauthError('SCRIPT_URL_MISSING', 'URL Web App Apps Script belum diisi.');
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : 0;

  let res;
  try {
    res = await fetch(scriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, folderId: targetFolderId || '', ...payload }),
      signal: controller ? controller.signal : undefined,
    });
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    throw oauthError(
      aborted ? 'SCRIPT_TIMEOUT' : 'SCRIPT_NETWORK',
      aborted
        ? 'Web App Apps Script terlalu lama merespons. Coba lagi.'
        : 'Gagal menghubungi Web App. Cek: (1) Code.gs sudah ditempel penuh dan punya fungsi doPost, (2) Who has access = "Anyone", (3) deployment memakai versi terbaru, (4) URL berakhiran /exec. Setelah diperbaiki: Deploy → Manage deployments → Edit → New version → Deploy.',
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (/accounts\.google\.com/i.test(res.url || '')) {
    throw oauthError(
      'SCRIPT_ACCESS',
      'Web App masih meminta login Google. Set "Who has access" ke "Anyone", lalu Deploy → Manage deployments → Edit → New version → Deploy.',
    );
  }

  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    const missing = raw.match(/Fungsi skrip tidak ditemukan:\s*([A-Za-z0-9_]+)/i);
    if (missing) {
      throw oauthError(
        'SCRIPT_NO_FUNCTION',
        `Web App belum memuat fungsi ${missing[1]}. Tempel ulang seluruh isi apps-script/Code.gs di project itu, simpan, lalu Deploy → Manage deployments → Edit → New version → Deploy.`,
      );
    }
    const bare = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    throw oauthError(
      'SCRIPT_BAD_RESPONSE',
      bare
        ? `Web App mengembalikan halaman error: ${bare.slice(0, 180)}`
        : 'Web App Apps Script mengembalikan respons kosong. Biasanya karena deployment belum memakai versi terbaru. Buka Executions di Apps Script untuk melihat detail.',
    );
  }

  if (!res.ok) {
    throw oauthError('SCRIPT_HTTP', data?.error || `Web App error (${res.status}).`);
  }
  if (!data || data.ok !== true) {
    throw oauthError('SCRIPT_ERROR', data?.error || 'Apps Script melaporkan error tanpa detail.');
  }
  return data;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const comma = text.indexOf(',');
      resolve(comma >= 0 ? text.slice(comma + 1) : text);
    };
    reader.onerror = () => reject(oauthError('FILE_READ', 'Gagal membaca file foto.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64, mimeType) {
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType || 'image/jpeg' });
}

/* ------------------------------------------------------------------ */
/* OAuth (mode lanjutan)                                              */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* REST helpers (mode OAuth)                                          */
/* ------------------------------------------------------------------ */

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
  if (scriptUrl) {
    const info = await scriptCall('ping');
    applyPing(info);
    return folderId;
  }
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
  if (scriptUrl) {
    const data = await blobToBase64(blob);
    const info = await scriptCall(
      'upload',
      {
        name,
        mimeType,
        description: String(description || '').slice(0, 900),
        properties: sanitizeProperties(properties),
        data,
      },
      { timeout: 120000 },
    );
    return info.file;
  }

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

/* ------------------------------------------------------------------ */
/* Public API                                                         */
/* ------------------------------------------------------------------ */

export const Drive = {
  get status() {
    return status;
  },
  get lastError() {
    return lastError;
  },
  get mode() {
    if (scriptUrl) return 'script';
    if (clientId) return 'oauth';
    return 'off';
  },
  get configured() {
    return Boolean(scriptUrl || clientId);
  },
  get connected() {
    if (scriptUrl) return status === 'on';
    return status === 'on' && Boolean(accessToken);
  },
  get folderId() {
    return folderId;
  },
  get targetFolderId() {
    return targetFolderId;
  },
  get folderLabel() {
    return scriptFolderLabel || folderMeta?.name || (targetFolderId ? 'Folder tujuan' : folderName);
  },
  get clientId() {
    return clientId;
  },
  get scriptUrl() {
    return scriptUrl;
  },
  get folderUrl() {
    const id = targetFolderId || folderId;
    return id ? `https://drive.google.com/drive/folders/${id}` : '';
  },

  subscribe(fn) {
    listeners.add(fn);
    fn({ status, connected: Drive.connected, folderId, mode: Drive.mode });
    return () => listeners.delete(fn);
  },

  configure({ clientId: id, scriptUrl: url, folderName: name, targetFolderId: nextTarget } = {}) {
    const nextId = (id || '').trim();
    const nextScript = normalizeScriptUrl(url);
    const nextTargetId = (nextTarget || '').trim();
    const targetChanged = nextTargetId !== targetFolderId;
    const scriptChanged = nextScript !== scriptUrl;

    if (nextId !== clientId) {
      client = null;
      accessToken = null;
      expiresAt = 0;
      tokenPromise = null;
      if (!nextScript && status === 'on') setStatus('off');
    }
    clientId = nextId;

    if (scriptChanged) {
      scriptUrl = nextScript;
      scriptFolderLabel = '';
      folderMeta = null;
      if (status !== 'off') setStatus('off');
    }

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
    lastError = '';
    if (scriptUrl) {
      setStatus('connecting');
      try {
        const info = await scriptCall('ping');
        applyPing(info);
        setStatus('on');
        emit();
        return true;
      } catch (err) {
        lastError = err?.message || 'Web App gagal dihubungi.';
        setStatus('error');
        throw err;
      }
    }

    if (!clientId) {
      throw oauthError('CLIENT_ID_MISSING', 'Isi URL Web App Apps Script atau OAuth Client ID terlebih dahulu.');
    }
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
      lastError = err?.message || 'Koneksi Google gagal.';
      setStatus('error');
      throw err;
    }
  },

  async restore() {
    lastError = '';
    if (scriptUrl) {
      setStatus('connecting');
      try {
        const info = await scriptCall('ping');
        applyPing(info);
        setStatus('on');
        emit();
        return true;
      } catch (err) {
        console.warn('DriveCam: restore Apps Script gagal', err);
        lastError = err?.message || 'Web App gagal dihubungi.';
        setStatus('error');
        return false;
      }
    }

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
    scriptUrl = '';
    scriptFolderLabel = '';
    lastError = '';
    setStatus('off');
    markConnectedOnce(false);
    if (token && window.google?.accounts?.oauth2) {
      try {
        google.accounts.oauth2.revoke(token, () => {});
      } catch {}
    }
    clearFolder();
    emit();
  },

  async ensureFolder() {
    return ensureFolder();
  },

  upload,

  async list({ pageToken = '', pageSize = 60 } = {}) {
    if (scriptUrl) {
      const info = await scriptCall('list', { pageToken, pageSize });
      return { files: info.files || [], nextPageToken: info.nextPageToken || '' };
    }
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
    if (scriptUrl) {
      const info = await scriptCall('get', { id });
      return info.file;
    }
    return api(`/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(FILE_FIELDS)}`);
  },

  async patch(id, body) {
    if (scriptUrl) {
      const info = await scriptCall('patch', { id, body });
      return info.file;
    }
    return api(`/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(FILE_FIELDS)}`, {
      method: 'PATCH',
      body,
    });
  },

  async remove(id) {
    if (scriptUrl) {
      await scriptCall('remove', { id });
      return true;
    }
    const res = await authFetch(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw await parseError(res);
    return true;
  },

  async media(id) {
    if (scriptUrl) {
      const info = await scriptCall('media', { id }, { timeout: 90000 });
      return base64ToBlob(info.data, info.mimeType);
    }
    const res = await authFetch(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    if (!res.ok) throw await parseError(res);
    return res.blob();
  },

  async makePublic(id) {
    if (scriptUrl) {
      await scriptCall('makePublic', { id });
      return true;
    }
    return api(`/files/${encodeURIComponent(id)}/permissions?fields=id`, {
      method: 'POST',
      body: { role: 'reader', type: 'anyone' },
    });
  },

  async removePublic(id, permissionId) {
    if (scriptUrl) {
      await scriptCall('removePublic', { id });
      return true;
    }
    if (!permissionId) return;
    const res = await authFetch(
      `${API}/files/${encodeURIComponent(id)}/permissions/${encodeURIComponent(permissionId)}`,
      { method: 'DELETE' },
    );
    if (!res.ok && res.status !== 404) throw await parseError(res);
  },

  async publishAll() {
    if (scriptUrl) {
      const info = await scriptCall('publishAll');
      return { published: Number(info.published) || 0, failed: Number(info.failed) || 0 };
    }
    const all = [];
    let pageToken = '';
    let guard = 0;
    do {
      const page = await this.list({ pageToken, pageSize: 100 });
      all.push(...(page.files || []));
      pageToken = page.nextPageToken || '';
      guard += 1;
    } while (pageToken && guard < 10);
    let published = 0;
    let failed = 0;
    for (const file of all) {
      if (permissionPublic(file)) {
        published += 1;
        continue;
      }
      try {
        await this.makePublic(file.id);
        published += 1;
      } catch {
        failed += 1;
      }
    }
    return { published, failed };
  },

  thumbUrl,
  permissionPublic,
};

/* Dipakai app untuk mengecek sesi OAuth tersimpan tanpa memicu popup. */
export function hasSavedDriveSession() {
  return settingsConnectedOnce();
}
