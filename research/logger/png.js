// Minimal PNG reader (8 bits or fewer per channel, not interlaced): bytes -> { width, height, data: RGBA }.
const zlib = require('zlib');
module.exports = function decode(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let w, h, depth, type, plte, trns; const idat = [];
  for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p), kind = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; if (d[12] || depth > 8) throw new Error('unsupported PNG'); }
    else if (kind === 'PLTE') plte = d; else if (kind === 'tRNS') trns = d; else if (kind === 'IDAT') idat.push(d); else if (kind === 'IEND') break;
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bpp = Math.max(1, (ch * depth) >> 3), stride = Math.ceil((w * ch * depth) / 8);
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = new Uint8ClampedArray(w * h * 4), max = (1 << depth) - 1;
  if (raw.length < (stride + 1) * h) throw new Error('short PNG');
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const at = y * (stride + 1), f = raw[at], row = Uint8Array.from(raw.subarray(at + 1, at + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      if (f === 1) row[i] += a; else if (f === 2) row[i] += b; else if (f === 3) row[i] += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    for (let x = 0; x < w; x++) {
      const s = (k) => (depth === 8 ? row[x * ch + k] : (row[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & max);
      let r, g, b, a = 255;
      if (type === 3) { const i = s(0); r = plte[i * 3]; g = plte[i * 3 + 1]; b = plte[i * 3 + 2]; if (trns && i < trns.length) a = trns[i]; }
      else if (type === 0 || type === 4) {
        const v = s(0); r = g = b = (v * 255) / max;
        if (type === 4) a = s(1); else if (trns && v === trns.readUInt16BE(0)) a = 0;
      } else { r = s(0); g = s(1); b = s(2); if (type === 6) a = s(3); else if (trns && r === trns.readUInt16BE(0) && g === trns.readUInt16BE(2) && b === trns.readUInt16BE(4)) a = 0; }
      out.set([r, g, b, a], (y * w + x) * 4);
    }
    prev = row;
  }
  return { width: w, height: h, data: out };
};
