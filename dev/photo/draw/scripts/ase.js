/* Aseprite (.ase/.aseprite) codec for zqwy draw.
 * Spec: https://github.com/aseprite/aseprite/blob/main/docs/ase-file-specs.md
 * Export writes a single-frame RGBA sprite; import reads frame 0 of RGBA,
 * indexed (8 bpp) and grayscale (16 bpp) sprites, including zlib-compressed cels. */

const HEADER_SIZE = 128;
const FRAME_HEADER_SIZE = 16;
const MAGIC_FILE = 0xa5e0;
const MAGIC_FRAME = 0xf1fa;
const CHUNK_LAYER = 0x2004;
const CHUNK_CEL = 0x2005;
const CHUNK_OLD_PALETTE_4 = 0x0004;
const CHUNK_OLD_PALETTE_17 = 0x0011;
const CHUNK_PALETTE = 0x2019;

function evenPad(n) {
  return n + (n % 2);
}

/** Create a valid Aseprite file from raw RGBA pixels. */
export function createAseBlob(width, height, rgba) {
  const w = Number(width) | 0;
  const h = Number(height) | 0;
  if (w < 1 || h < 1 || w > 65535 || h > 65535) throw new Error("Недопустимый размер спрайта");
  if (!rgba || rgba.length < w * h * 4) throw new Error("Недостаточно данных RGBA");

  const nameBytes = new TextEncoder().encode("Layer 1");
  const layerChunkSize = 6 + evenPad(16 + 2 + nameBytes.length);
  const celChunkSize = 6 + 16 + 4 + w * h * 4;
  const frameSize = FRAME_HEADER_SIZE + layerChunkSize + celChunkSize;
  const fileSize = HEADER_SIZE + frameSize;

  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let off = 0;
  const w8 = (v) => { view.setUint8(off, v); off += 1; };
  const w16 = (v) => { view.setUint16(off, v, true); off += 2; };
  const w16s = (v) => { view.setInt16(off, v, true); off += 2; };
  const w32 = (v) => { view.setUint32(off, v >>> 0, true); off += 4; };
  const skip = (n) => { off += n; };

  // Header (128 bytes)
  w32(fileSize);
  w16(MAGIC_FILE);
  w16(1);             // frames
  w16(w);
  w16(h);
  w16(32);            // RGBA
  w32(1);             // flags: layer opacity valid
  w16(0);             // deprecated speed
  w32(0); w32(0);     // reserved
  w8(0);              // transparent palette index
  skip(3);            // ignore
  w16(0);             // num colors
  w8(1); w8(1);       // pixel aspect ratio 1:1
  w16s(0); w16s(0);   // grid origin
  w16(16); w16(16);   // grid size
  skip(84);           // future

  // Frame header (16 bytes)
  w32(frameSize);
  w16(MAGIC_FRAME);
  w16(2);             // old chunk count: LAYER + CEL (0xFFFF sentinel breaks LibreSprite)
  w16(100);           // duration ms
  skip(2);            // future
  w32(2);             // new chunk count: LAYER + CEL

  // LAYER chunk
  w32(layerChunkSize);
  w16(CHUNK_LAYER);
  w16(3);             // visible | editable
  w16(0);             // normal layer
  w16(0);             // child level
  w16(w); w16(h);     // default layer size
  w16(0);             // blend mode: normal
  w8(255);            // opacity
  skip(3);            // future
  w16(nameBytes.length);
  u8.set(nameBytes, off);
  off += evenPad(nameBytes.length);

  // CEL chunk (raw RGBA, bottom-left origin not needed: x=0, y=0)
  w32(celChunkSize);
  w16(CHUNK_CEL);
  w16(0);             // layer index
  w16s(0); w16s(0);   // x, y
  w8(255);            // opacity
  w16(0);             // raw image
  w16s(0);            // z-index
  skip(5);            // future
  w16(w); w16(h);
  u8.set(rgba.subarray(0, w * h * 4), off);

  return new Blob([buf], { type: "application/octet-stream" });
}

async function inflateZlib(bytes) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("Браузер не поддерживает распаковку сжатых ASE-файлов");
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function decodePixels(raw, w, h, depth, palette, transparentIndex) {
  const count = w * h;
  const out = new Uint8ClampedArray(count * 4);
  if (depth === 32) {
    if (raw.length < count * 4) throw new Error("Повреждённые пиксели RGBA в ASE");
    out.set(raw.subarray(0, count * 4));
  } else if (depth === 8) {
    if (raw.length < count) throw new Error("Повреждённые индексированные пиксели в ASE");
    for (let i = 0; i < count; i++) {
      const idx = raw[i];
      const p = palette[idx] || [0, 0, 0, 255];
      out[i * 4] = p[0];
      out[i * 4 + 1] = p[1];
      out[i * 4 + 2] = p[2];
      out[i * 4 + 3] = idx === transparentIndex ? 0 : p[3];
    }
  } else if (depth === 16) {
    if (raw.length < count * 2) throw new Error("Повреждённые пиксели Grayscale в ASE");
    for (let i = 0; i < count; i++) {
      const value = raw[i * 2];
      out[i * 4] = value;
      out[i * 4 + 1] = value;
      out[i * 4 + 2] = value;
      out[i * 4 + 3] = raw[i * 2 + 1];
    }
  } else {
    throw new Error("Неподдерживаемая глубина цвета ASE: " + depth);
  }
  return out;
}

/** Parse frame 0 of an Aseprite file into { width, height, rgba }. */
export async function parseAseBuffer(buffer) {
  const u8 = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (u8.length < HEADER_SIZE || view.getUint16(4, true) !== MAGIC_FILE) {
    throw new Error("Файл не является Aseprite (.ase / .aseprite)");
  }
  const frames = view.getUint16(6, true);
  const width = view.getUint16(8, true);
  const height = view.getUint16(10, true);
  const depth = view.getUint16(12, true);
  const headerFlags = view.getUint32(14, true);
  const transparentIndex = u8[28];
  const numColors = view.getUint16(32, true);
  if (!frames || width < 1 || height < 1 || width > 4096 || height > 4096) {
    throw new Error("Недопустимые размеры спрайта в ASE");
  }

  const palette = Array.from({ length: Math.max(256, numColors) }, () => [0, 0, 0, 255]);
  const layers = [];
  const frameCels = Array.from({ length: frames }, () => []);
  let hasNewPalette = false;
  let off = HEADER_SIZE;

  for (let f = 0; f < frames && off + FRAME_HEADER_SIZE <= u8.length; f++) {
    const frameBytes = view.getUint32(off, true);
    const magic = view.getUint16(off + 4, true);
    const oldCount = view.getUint16(off + 6, true);
    const newCount = view.getUint32(off + 12, true);
    if (magic !== MAGIC_FRAME || frameBytes < FRAME_HEADER_SIZE) {
      throw new Error("Повреждён заголовок кадра ASE");
    }
    const frameEnd = Math.min(u8.length, off + frameBytes);
    off += FRAME_HEADER_SIZE;
    const chunkCount = oldCount === 0xffff ? newCount : oldCount;

    for (let c = 0; c < chunkCount && off + 6 <= frameEnd; c++) {
      const size = view.getUint32(off, true);
      const type = view.getUint16(off + 4, true);
      if (size < 6 || off + size > u8.length) break;
      const start = off + 6;
      const end = off + size;

      if (type === CHUNK_LAYER && f === 0 && end - start >= 16) {
        const flags = view.getUint16(start, true);
        const layerType = view.getUint16(start + 2, true);
        const opacity = u8[start + 12];
        const nameLen = view.getUint16(start + 16, true);
        layers.push({
          visible: (flags & 1) !== 0,
          type: layerType,
          opacity: (headerFlags & 1) ? opacity : 255,
          extra: (layerType === 2 ? 4 : 0) + ((headerFlags & 4) ? 16 : 0) + nameLen,
        });
      } else if (type === CHUNK_PALETTE && end - start >= 20) {
        const total = view.getUint32(start, true);
        const from = view.getUint32(start + 4, true);
        const to = view.getUint32(start + 8, true);
        let p = start + 20;
        for (let i = from; i <= to && i < total && p + 6 <= end; i++) {
          const entryFlags = view.getUint16(p, true);
          palette[i] = [u8[p + 2], u8[p + 3], u8[p + 4], u8[p + 5]];
          p += 6;
          if (entryFlags & 1 && p + 2 <= end) p += 2 + view.getUint16(p, true);
        }
        hasNewPalette = true;
      } else if (type === CHUNK_OLD_PALETTE_4 && !hasNewPalette && end - start >= 2) {
        const packets = view.getUint16(start, true);
        let p = start + 2;
        let idx = 0;
        for (let k = 0; k < packets && p + 2 <= end; k++) {
          idx += u8[p];
          const count = u8[p + 1] || 256;
          p += 2;
          for (let j = 0; j < count && p + 3 <= end; j++, idx++) {
            palette[idx] = [u8[p], u8[p + 1], u8[p + 2], 255];
            p += 3;
          }
        }
      } else if (type === CHUNK_OLD_PALETTE_17 && !hasNewPalette && end - start >= 2) {
        const packets = view.getUint16(start, true);
        let p = start + 2;
        let idx = 0;
        for (let k = 0; k < packets && p + 2 <= end; k++) {
          idx += u8[p];
          const count = u8[p + 1] || 256;
          p += 2;
          for (let j = 0; j < count && p + 3 <= end; j++, idx++) {
            palette[idx] = [u8[p] * 4, u8[p + 1] * 4, u8[p + 2] * 4, 255];
            p += 3;
          }
        }
      } else if (type === CHUNK_CEL && end - start >= 16) {
        const layer = view.getUint16(start, true);
        const x = view.getInt16(start + 2, true);
        const y = view.getInt16(start + 4, true);
        const opacity = u8[start + 6];
        const celType = view.getUint16(start + 7, true);
        const zIndex = view.getInt16(start + 9, true);
        let p = start + 16;
        if (celType === 0 && p + 4 <= end) {
          const cw = view.getUint16(p, true);
          const ch = view.getUint16(p + 2, true);
          p += 4;
          const bpp = depth === 32 ? 4 : (depth === 16 ? 2 : 1);
          if (p + cw * ch * bpp <= end) {
            frameCels[f].push({ layer, x, y, opacity, zIndex, w: cw, h: ch, raw: u8.subarray(p, p + cw * ch * bpp) });
          }
        } else if (celType === 1 && p + 2 <= end) {
          frameCels[f].push({ layer, x, y, opacity, zIndex, linkedFrame: view.getUint16(p, true) });
        } else if (celType === 2 && p + 4 <= end) {
          const cw = view.getUint16(p, true);
          const ch = view.getUint16(p + 2, true);
          p += 4;
          const raw = await inflateZlib(u8.subarray(p, end));
          frameCels[f].push({ layer, x, y, opacity, zIndex, w: cw, h: ch, raw });
        } else if (celType === 3 && p + 4 <= end) {
          const cw = view.getUint16(p, true);
          const ch = view.getUint16(p + 2, true);
          p += 4;
          const bpp = depth === 32 ? 4 : (depth === 16 ? 2 : 1);
          const raw = new Uint8Array(cw * ch * bpp);
          let q = p;
          for (let row = 0; row < ch; row++) {
            const rowStart = row * cw * bpp;
            let rowPos = 0;
            while (rowPos < cw * bpp && q < end) {
              const n = u8[q++];
              if (n >= 128) {
                const rep = 257 - n;
                const px = u8.subarray(q, Math.min(end, q + bpp));
                q += px.length;
                for (let k = 0; k < rep && rowPos < cw * bpp && px.length === bpp; k++, rowPos += bpp) {
                  raw.set(px, rowStart + rowPos);
                }
              } else {
                const bytes = (n + 1) * bpp;
                const src = u8.subarray(q, Math.min(end, q + bytes));
                raw.set(src, rowStart + rowPos);
                q += src.length;
                rowPos += src.length;
              }
            }
          }
          frameCels[f].push({ layer, x, y, opacity, zIndex, w: cw, h: ch, raw });
        }
      }
      off += size;
    }
    off = frameEnd;
  }

  const resolveLinked = (cel, depthGuard = 0) => {
    if (cel.raw || depthGuard > 16) return cel;
    if (cel.linkedFrame != null) {
      const target = (frameCels[cel.linkedFrame] || []).find((c) => c.layer === cel.layer);
      if (target) {
        return resolveLinked({ ...target, x: cel.x, y: cel.y, opacity: cel.opacity, zIndex: cel.zIndex }, depthGuard + 1);
      }
    }
    return cel;
  };

  // Spec NOTE.5: back-to-front order is layerIndex + zIndex, then zIndex.
  const ordered = (frameCels[0] || []).map(resolveLinked).sort((a, b) => {
    const ao = a.layer + a.zIndex;
    const bo = b.layer + b.zIndex;
    return ao - bo || a.zIndex - b.zIndex;
  });

  const out = new Uint8ClampedArray(width * height * 4);
  for (const cel of ordered) {
    if (!cel.raw || !cel.w || !cel.h) continue;
    const layer = layers[cel.layer];
    if (layer && !layer.visible) continue;
    const alpha = Math.round((cel.opacity / 255) * ((layer ? layer.opacity : 255) / 255) * 255);
    if (alpha <= 0) continue;
    const pixels = decodePixels(cel.raw, cel.w, cel.h, depth, palette, transparentIndex);
    for (let row = 0; row < cel.h; row++) {
      const dy = cel.y + row;
      if (dy < 0 || dy >= height) continue;
      for (let col = 0; col < cel.w; col++) {
        const dx = cel.x + col;
        if (dx < 0 || dx >= width) continue;
        const si = (row * cel.w + col) * 4;
        const di = (dy * width + dx) * 4;
        const sa = (pixels[si + 3] * alpha) / (255 * 255);
        if (sa <= 0) continue;
        const da = out[di + 3] / 255;
        const oa = sa + da * (1 - sa);
        if (oa <= 0) continue;
        for (let ch = 0; ch < 3; ch++) {
          out[di + ch] = Math.round((pixels[si + ch] * sa + out[di + ch] * da * (1 - sa)) / oa);
        }
        out[di + 3] = Math.round(oa * 255);
      }
    }
  }
  return { width, height, rgba: out };
}
