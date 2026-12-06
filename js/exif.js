/**
 * Penulis EXIF minimal: menyisipkan GPS + tanggal + info kamera ke JPEG.
 * Dipakai supaya foto yang diunduh / ada di Drive benar-benar punya
 * koordinat di metadata (bukan cuma stempel visual).
 */

const T = { BYTE: 1, ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5, UNDEFINED: 7 };

const encoder = new TextEncoder();

function ascii(value) {
  const raw = encoder.encode(String(value));
  const out = new Uint8Array(raw.length + 1);
  out.set(raw);
  return out;
}

function u16(value) {
  const out = new Uint8Array(2);
  new DataView(out.buffer).setUint16(0, value, true);
  return out;
}

function u32(value) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value >>> 0, true);
  return out;
}

function rational(num, den = 1) {
  const out = new Uint8Array(8);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, Math.max(0, Math.round(num)) >>> 0, true);
  dv.setUint32(4, Math.max(1, Math.round(den)) >>> 0, true);
  return out;
}

function rationals(list) {
  const out = new Uint8Array(list.length * 8);
  list.forEach(([num, den], i) => out.set(rational(num, den), i * 8));
  return out;
}

function concatBytes(chunks) {
  const total = chunks.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function exifDate(date) {
  return (
    `${date.getFullYear()}:${pad2(date.getMonth() + 1)}:${pad2(date.getDate())} ` +
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  );
}

function offsetTime(date) {
  const mins = -date.getTimezoneOffset();
  const sign = mins >= 0 ? '+' : '-';
  const abs = Math.abs(mins);
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

function utcStamp(date) {
  return (
    `${date.getUTCFullYear()}:${pad2(date.getUTCMonth() + 1)}:${pad2(date.getUTCDate())} ` +
    `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}`
  );
}

/** Derajat desimal -> 3 nilai RATIONAL (derajat, menit, detik). */
function dms(value) {
  const abs = Math.abs(value);
  let deg = Math.floor(abs);
  let minFloat = (abs - deg) * 60;
  let min = Math.floor(minFloat);
  let sec = Math.round((minFloat - min) * 60 * 10000);
  if (sec >= 60 * 10000) {
    sec = 0;
    min += 1;
  }
  if (min >= 60) {
    min = 0;
    deg += 1;
  }
  return rationals([
    [deg, 1],
    [min, 1],
    [sec, 10000],
  ]);
}

function layoutIfd(entries, dataStart) {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  let cursor = dataStart;
  const records = sorted.map((entry) => {
    const inline = entry.bytes.length <= 4;
    let offset = 0;
    if (!inline) {
      offset = cursor;
      cursor += entry.bytes.length;
      if (cursor % 2) cursor += 1;
    }
    return { ...entry, inline, offset };
  });
  return { records, tableSize: 2 + records.length * 12 + 4, dataEnd: cursor };
}

function writeIfd(target, layout, ifdOffset) {
  const dv = new DataView(target.buffer, target.byteOffset, target.byteLength);
  dv.setUint16(ifdOffset, layout.records.length, true);
  let p = ifdOffset + 2;
  for (const entry of layout.records) {
    dv.setUint16(p, entry.tag, true);
    dv.setUint16(p + 2, entry.type, true);
    dv.setUint32(p + 4, entry.count, true);
    if (entry.inline) {
      target.set(entry.bytes, p + 8);
    } else {
      dv.setUint32(p + 8, entry.offset, true);
    }
    p += 12;
  }
  dv.setUint32(p, 0, true);
  // Data eksternal
  for (const entry of layout.records) {
    if (!entry.inline) target.set(entry.bytes, entry.offset);
  }
}

function buildTiff(meta) {
  const date = meta.date instanceof Date ? meta.date : new Date(meta.date || Date.now());
  const lat = Number(meta.lat);
  const lng = Number(meta.lng);
  const hasGps = Number.isFinite(lat) && Number.isFinite(lng);
  const altitude = Number(meta.altitude);
  const hasAltitude = hasGps && Number.isFinite(altitude);

  const ifd0 = [
    { tag: 0x010f, type: T.ASCII, count: 0, bytes: ascii(meta.make || 'DriveCam') },
    { tag: 0x0110, type: T.ASCII, count: 0, bytes: ascii(meta.model || 'DriveCam Web Camera') },
    { tag: 0x0131, type: T.ASCII, count: 0, bytes: ascii('DriveCam 1.0') },
    { tag: 0x0132, type: T.ASCII, count: 0, bytes: ascii(exifDate(date)) },
    { tag: 0x0112, type: T.SHORT, count: 1, bytes: u16(1) },
  ];
  for (const entry of ifd0) entry.count = entry.bytes.length / (entry.type === T.ASCII ? 1 : entry.type === T.SHORT ? 2 : 1);

  const exif = [
    { tag: 0x9000, type: T.UNDEFINED, count: 4, bytes: encoder.encode('0232') },
    { tag: 0x9003, type: T.ASCII, count: 0, bytes: ascii(exifDate(date)) },
    { tag: 0x9004, type: T.ASCII, count: 0, bytes: ascii(exifDate(date)) },
    { tag: 0x9011, type: T.ASCII, count: 0, bytes: ascii(offsetTime(date)) },
    { tag: 0xa001, type: T.SHORT, count: 1, bytes: u16(1) },
  ];
  for (const entry of exif) if (entry.tag === 0x9003 || entry.tag === 0x9004 || entry.tag === 0x9011) entry.count = entry.bytes.length;

  const gps = [];
  if (hasGps) {
    const utc = utcStamp(date);
    gps.push(
      { tag: 0x0000, type: T.BYTE, count: 4, bytes: new Uint8Array([2, 3, 0, 0]) },
      { tag: 0x0001, type: T.ASCII, count: 2, bytes: ascii(lat >= 0 ? 'N' : 'S') },
      { tag: 0x0002, type: T.RATIONAL, count: 3, bytes: dms(lat) },
      { tag: 0x0003, type: T.ASCII, count: 2, bytes: ascii(lng >= 0 ? 'E' : 'W') },
      { tag: 0x0004, type: T.RATIONAL, count: 3, bytes: dms(lng) },
      { tag: 0x0007, type: T.RATIONAL, count: 3, bytes: rationals([[date.getUTCHours(), 1], [date.getUTCMinutes(), 1], [date.getUTCSeconds(), 1]]) },
      { tag: 0x001d, type: T.ASCII, count: 11, bytes: ascii(utc.slice(0, 10)) },
      { tag: 0x0012, type: T.ASCII, count: 7, bytes: ascii('WGS-84') },
    );
    if (hasAltitude) {
      gps.push(
        { tag: 0x0005, type: T.BYTE, count: 1, bytes: new Uint8Array([altitude < 0 ? 1 : 0]) },
        { tag: 0x0006, type: T.RATIONAL, count: 1, bytes: rational(Math.abs(altitude), 1) },
      );
    }
  }

  // Hitung ukuran IFD0 termasuk pointer Exif/GPS.
  const ifd0Count = ifd0.length + 1 + (hasGps ? 1 : 0);
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const exifOffset = 8 + ifd0Size;
  const exifSize = 2 + exif.length * 12 + 4;
  const gpsOffset = exifOffset + exifSize;
  const gpsSize = hasGps ? 2 + gps.length * 12 + 4 : 0;
  const dataStart = 8 + ifd0Size + exifSize + gpsSize;

  ifd0.push({ tag: 0x8769, type: T.LONG, count: 1, bytes: u32(exifOffset) });
  if (hasGps) ifd0.push({ tag: 0x8825, type: T.LONG, count: 1, bytes: u32(gpsOffset) });

  const l0 = layoutIfd(ifd0, dataStart);
  const l1 = layoutIfd(exif, l0.dataEnd);
  const l2 = hasGps ? layoutIfd(gps, l1.dataEnd) : { records: [], tableSize: 0, dataEnd: l1.dataEnd };
  const total = l2.dataEnd;

  const tiff = new Uint8Array(total);
  const dv = new DataView(tiff.buffer);
  // Header TIFF little-endian.
  tiff[0] = 0x49;
  tiff[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, 8, true);

  writeIfd(tiff, l0, 8);
  writeIfd(tiff, l1, exifOffset);
  if (hasGps) writeIfd(tiff, l2, gpsOffset);

  return tiff;
}

function isExifSegment(bytes, pos) {
  return (
    bytes[pos] === 0x45 && // E
    bytes[pos + 1] === 0x78 && // x
    bytes[pos + 2] === 0x69 && // i
    bytes[pos + 3] === 0x66 // f
  );
}

export function insertExif(jpegBytes, meta) {
  if (!(jpegBytes instanceof Uint8Array)) jpegBytes = new Uint8Array(jpegBytes);
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    throw new Error('Bukan JPEG valid');
  }

  const tiff = buildTiff(meta);
  const payload = new Uint8Array(6 + tiff.length);
  payload.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 0); // "Exif\0\0"
  payload.set(tiff, 6);

  const segmentLength = payload.length + 2;
  if (segmentLength > 0xffff) throw new Error('Segmen EXIF terlalu besar');
  const app1 = new Uint8Array(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (segmentLength >> 8) & 0xff;
  app1[3] = segmentLength & 0xff;
  app1.set(payload, 4);

  let insertAt = 2;
  let cursor = 2;
  const drop = [];
  while (cursor + 4 <= jpegBytes.length && jpegBytes[cursor] === 0xff) {
    const marker = jpegBytes[cursor + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      cursor += 2;
      continue;
    }
    const size = (jpegBytes[cursor + 2] << 8) | jpegBytes[cursor + 3];
    if (size < 2) break;
    if (marker < 0xe0 || marker > 0xef) break;
    if (marker === 0xe1 && isExifSegment(jpegBytes, cursor + 4)) {
      drop.push([cursor, cursor + 2 + size]);
    }
    if (marker === 0xe0) insertAt = cursor + 2 + size;
    cursor += 2 + size;
  }

  const chunks = [jpegBytes.subarray(0, insertAt), app1];
  let from = insertAt;
  for (const [start, end] of drop) {
    if (start < insertAt) continue;
    if (start > from) chunks.push(jpegBytes.subarray(from, start));
    from = Math.max(from, end);
  }
  if (from < jpegBytes.length) chunks.push(jpegBytes.subarray(from));

  const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export async function embedGpsExif(blob, meta) {
  if (!Number.isFinite(Number(meta?.lat)) || !Number.isFinite(Number(meta?.lng))) return blob;
  try {
    const raw = new Uint8Array(await blob.arrayBuffer());
    const out = insertExif(raw, meta);
    return new Blob([out], { type: 'image/jpeg' });
  } catch (err) {
    console.warn('DriveCam: gagal menyisipkan EXIF GPS', err);
    return blob;
  }
}
