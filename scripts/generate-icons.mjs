// Generates crisp, standalone PWA icons (192, 512, maskable-512) using pure Node zlib PNG encoding.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve(process.cwd(), 'client/public/icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, t, data, crc]);
}

function writePng(filePath, size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(filePath, png);
}

function blendPixel(buf, size, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
  const idx = (y * size + x) * 4;
  const srcA = Math.min(1, a);
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const radiusScale = maskable ? 0.36 : 0.44;
  const cornerR = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Rounded square mask
      let inside = 1;
      if (cornerR > 0) {
        const dx = Math.max(cornerR - x, x - (size - 1 - cornerR), 0);
        const dy = Math.max(cornerR - y, y - (size - 1 - cornerR), 0);
        const dist = Math.hypot(dx, dy);
        if (dist > cornerR) {
          inside = 0;
        } else if (dist > cornerR - 1.2) {
          inside = cornerR - dist;
        }
      }
      if (inside <= 0) continue;

      // Dark obsidian radial gradient
      const dNorm = Math.hypot(x - cx, y - cy) / (size * 0.65);
      const t = Math.min(1, dNorm);
      let r = Math.round(24 * (1 - t) + 11 * t);
      let g = Math.round(27 * (1 - t) + 13 * t);
      let b = Math.round(38 * (1 - t) + 17 * t);

      // Subtle radar sweep sector in upper-right quadrant (emerald/crimson glow)
      const angle = Math.atan2(y - cy, x - cx);
      const dist = Math.hypot(x - cx, y - cy);
      const outerR = size * radiusScale;
      if (dist < outerR && angle > -1.3 && angle < -0.15) {
        const sweep = 1 - (-0.15 - angle) / 1.15;
        const glow = Math.pow(sweep, 1.8) * 0.28 * (1 - (dist / outerR) * 0.35);
        r = Math.round(r + 255 * glow * 0.9);
        g = Math.round(g + 59 * glow * 0.6);
        b = Math.round(b + 92 * glow * 0.7);
      }

      blendPixel(buf, size, x, y, r, g, b, inside);

      // Radar rings
      const rings = [
        { r: outerR, w: size * 0.022, col: [255, 59, 92], a: 0.92 },
        { r: outerR * 0.66, w: size * 0.014, col: [255, 255, 255], a: 0.2 },
        { r: outerR * 0.34, w: size * 0.014, col: [16, 185, 129], a: 0.6 },
      ];
      for (const ring of rings) {
        const diff = Math.abs(dist - ring.r);
        if (diff < ring.w) {
          const edge = Math.max(0, 1 - Math.max(0, diff - ring.w * 0.45) / (ring.w * 0.55));
          blendPixel(buf, size, x, y, ring.col[0], ring.col[1], ring.col[2], ring.a * edge * inside);
        }
      }

      // Crosshair ticks
      const onH = Math.abs(y - cy) < size * 0.009 && dist > outerR * 0.46 && dist < outerR * 1.08;
      const onV = Math.abs(x - cx) < size * 0.009 && dist > outerR * 0.46 && dist < outerR * 1.08;
      if (onH || onV) {
        blendPixel(buf, size, x, y, 255, 255, 255, 0.32 * inside);
      }

      // Center Seeker pulse dot
      const centerDot = outerR * 0.14;
      if (dist < centerDot) {
        const aa = Math.min(1, centerDot - dist + 0.5);
        blendPixel(buf, size, x, y, 255, 59, 92, aa * inside);
      } else if (dist < centerDot * 2.1) {
        const halo = (1 - (dist - centerDot) / (centerDot * 1.1)) * 0.35;
        blendPixel(buf, size, x, y, 255, 59, 92, halo * inside);
      }

      // Target blip (Hider Emerald) inside upper-right
      const bx = cx + outerR * 0.48;
      const by = cy - outerR * 0.34;
      const bdist = Math.hypot(x - bx, y - by);
      const br = outerR * 0.11;
      if (bdist < br) {
        const aa = Math.min(1, br - bdist + 0.5);
        blendPixel(buf, size, x, y, 16, 185, 129, aa * inside);
      } else if (bdist < br * 2.2) {
        const halo = (1 - (bdist - br) / (br * 1.2)) * 0.5;
        blendPixel(buf, size, x, y, 16, 185, 129, halo * inside);
      }
    }
  }
  return buf;
}

writePng(path.join(outDir, 'icon-192.png'), 192, renderIcon(192, false));
writePng(path.join(outDir, 'icon-512.png'), 512, renderIcon(512, false));
writePng(path.join(outDir, 'icon-maskable-512.png'), 512, renderIcon(512, true));
console.log('Generated PWA icons in', outDir);
