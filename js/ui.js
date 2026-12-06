/* Utilitas UI kecil: DOM, ikon, toast, sheet, dialog konfirmasi. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const SVG_NS = 'http://www.w3.org/2000/svg';

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  if (cls) svg.setAttribute('class', cls);
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.appendChild(use);
  return svg;
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }
  return node;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* ---------------- Toast ---------------- */
const TOAST_ICON = { ok: 'check', err: 'close', info: 'info' };

export function toast(message, type = 'info', ms = 3200) {
  const wrap = $('#toasts');
  if (!wrap) return;
  const node = el('div', { class: `toast ${type}` });
  node.appendChild(icon(TOAST_ICON[type] || 'info'));
  node.appendChild(el('span', { text: message }));
  wrap.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 260);
  }, ms);
}

/* ---------------- Sheets ---------------- */
const backdrop = $('#sheetBackdrop');
let openSheetEl = null;
let backdropTimer = 0;

export function openSheet(id) {
  closeSheet(true);
  const sheet = typeof id === 'string' ? document.getElementById(id) : id;
  if (!sheet) return;
  openSheetEl = sheet;
  sheet.hidden = false;
  backdrop.hidden = false;
  clearTimeout(backdropTimer);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      sheet.classList.add('is-open');
      backdrop.classList.add('is-open');
    });
  });
  document.documentElement.style.overflow = 'hidden';
}

export function closeSheet(immediate = false) {
  if (!openSheetEl) return;
  const sheet = openSheetEl;
  openSheetEl = null;
  sheet.classList.remove('is-open');
  backdrop.classList.remove('is-open');
  const finish = () => {
    if (openSheetEl === sheet) return;
    sheet.hidden = true;
    if (!openSheetEl) backdrop.hidden = true;
    document.documentElement.style.overflow = '';
  };
  if (immediate) finish();
  else {
    clearTimeout(backdropTimer);
    backdropTimer = setTimeout(finish, 340);
  }
}

export function isSheetOpen() {
  return Boolean(openSheetEl);
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-sheet]')) closeSheet();
  if (e.target === backdrop) closeSheet();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#confirmModal').hidden) return; // ditangani dialog
    if (!$('#photoModal').hidden) {
      $('#photoModal').hidden = true;
      return;
    }
    closeSheet();
  }
});

/* ---------------- Confirm ---------------- */
let confirmResolve = null;

export function confirmAction({
  title = 'Yakin?',
  message = '',
  okText = 'Lanjut',
  cancelText = 'Batal',
  danger = false,
  checkbox = '',
} = {}) {
  return new Promise((resolve) => {
    if (confirmResolve) confirmResolve(false);
    confirmResolve = resolve;

    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = message;
    const ok = $('#btnConfirmOk');
    ok.textContent = okText;
    ok.classList.toggle('btn-danger', danger);
    ok.classList.toggle('btn-primary', !danger);
    $('#btnConfirmCancel').textContent = cancelText;

    const checkRow = $('#confirmCheckRow');
    const check = $('#confirmCheck');
    check.checked = false;
    checkRow.hidden = !checkbox;
    $('#confirmCheckText').textContent = checkbox;

    $('#confirmModal').hidden = false;
    setTimeout(() => ok.focus(), 50);
  });
}

function settleConfirm(value) {
  $('#confirmModal').hidden = true;
  const resolve = confirmResolve;
  confirmResolve = null;
  if (resolve) resolve(value);
}

$('#btnConfirmOk').addEventListener('click', () => {
  const checkbox = $('#confirmCheckRow');
  settleConfirm(!checkbox.hidden ? { ok: true, checked: $('#confirmCheck').checked } : { ok: true, checked: false });
});
$('#btnConfirmCancel').addEventListener('click', () => settleConfirm({ ok: false, checked: false }));
$('#confirmModal').addEventListener('click', (e) => {
  if (e.target.id === 'confirmModal') settleConfirm({ ok: false, checked: false });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#confirmModal').hidden) settleConfirm({ ok: false, checked: false });
});

/* ---------------- Format ---------------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatDate(value, withTime = true) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (!withTime) return base;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${base} · ${hh}.${mm}`;
}

export function formatShortDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function formatRelative(value) {
  const d = value instanceof Date ? value : new Date(value);
  const diff = Date.now() - d.getTime();
  if (!Number.isFinite(diff)) return '';
  const min = Math.round(diff / 60000);
  if (min < 1) return 'baru saja';
  if (min < 60) return `${min} menit lalu`;
  const hour = Math.round(min / 60);
  if (hour < 24) return `${hour} jam lalu`;
  const day = Math.round(hour / 24);
  if (day < 7) return `${day} hari lalu`;
  return formatDate(d, false);
}

export function formatCoords(lat, lng, accuracy) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  const ns = lat >= 0 ? 'LU' : 'LS';
  const ew = lng >= 0 ? 'BT' : 'BB';
  const acc = Number.isFinite(accuracy) ? ` · ±${Math.round(accuracy)} m` : '';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}${acc}`;
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
