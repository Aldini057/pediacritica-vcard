/**
 * Zero-dependency ISO/IEC 18004 QR Code Generator (Byte mode, ECC Level M, Versions 1–10).
 * Supports URLs up to 213 UTF-8 bytes with full Reed-Solomon GF(256) error correction.
 */

// ECC Level M specification: [ecPerBlock, [[numBlocks, dataPerBlock], ...]]
const VERSION_SPECS_M = {
  1: { ecPerBlock: 10, groups: [[1, 16]], align: [] },
  2: { ecPerBlock: 16, groups: [[1, 28]], align: [6, 18] },
  3: { ecPerBlock: 26, groups: [[1, 44]], align: [6, 22] },
  4: { ecPerBlock: 18, groups: [[2, 32]], align: [6, 26] },
  5: { ecPerBlock: 24, groups: [[2, 43]], align: [6, 30] },
  6: { ecPerBlock: 16, groups: [[4, 27]], align: [6, 34] },
  7: { ecPerBlock: 18, groups: [[4, 31]], align: [6, 22, 38] },
  8: { ecPerBlock: 22, groups: [[2, 38], [2, 39]], align: [6, 24, 42] },
  9: { ecPerBlock: 22, groups: [[3, 36], [2, 37]], align: [6, 26, 46] },
  10: { ecPerBlock: 26, groups: [[4, 43], [1, 44]], align: [6, 28, 50] },
};

// GF(256) tables with primitive polynomial 0x11d (285)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i);
  return out;
}

function totalDataCodewords(spec) {
  return spec.groups.reduce((sum, [n, len]) => sum + n * len, 0);
}

function pickVersion(byteLength) {
  for (let v = 1; v <= 10; v++) {
    const countBits = v <= 9 ? 8 : 16;
    const totalBits = totalDataCodewords(VERSION_SPECS_M[v]) * 8;
    const maxBytes = Math.floor((totalBits - 4 - countBits) / 8);
    if (byteLength <= maxBytes) return v;
  }
  throw new Error(`Texto demasiado largo para QR v1–v10 (${byteLength} bytes).`);
}

function encodeDataCodewords(bytes, version, totalData) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode 0100 (Byte)
  pushBits(0b0100, 4);
  const countBits = version <= 9 ? 8 : 16;
  pushBits(bytes.length, countBits);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  const maxBits = totalData * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);

  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalData);
  const dataByteLen = bits.length / 8;
  for (let i = 0; i < dataByteLen; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    codewords[i] = b;
  }

  const pads = [0xec, 0x11];
  for (let i = dataByteLen; i < totalData; i++) {
    codewords[i] = pads[(i - dataByteLen) % 2];
  }
  return codewords;
}

function buildFinalCodewords(dataCodewords, spec) {
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;

  for (const [count, len] of spec.groups) {
    for (let i = 0; i < count; i++) {
      const block = dataCodewords.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(block);
      ecBlocks.push(rsComputeEc(block, spec.ecPerBlock));
    }
  }

  const out = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) out.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const block of ecBlocks) {
      out.push(block[i]);
    }
  }
  return out;
}

function computeFormatBits(eccLevelBits, maskId) {
  // ECC Level M = 00
  const data = (eccLevelBits << 3) | maskId;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version) {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function createMatrix(size) {
  return Array.from({ length: size }, () => new Uint8Array(size));
}

function placeFinder(modules, isFunc, row, col, size) {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
      isFunc[rr][cc] = 1;
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      modules[rr][cc] = inOuter && (isBorder || isCenter) ? 1 : 0;
    }
  }
}

function placeAlignment(modules, isFunc, centerR, centerC) {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = centerR + r;
      const cc = centerC + c;
      isFunc[rr][cc] = 1;
      const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
      modules[rr][cc] = dark ? 1 : 0;
    }
  }
}

function drawFormatBits(modules, isFunc, size, maskId) {
  const format = computeFormatBits(0b00, maskId); // Level M = 00
  const bit = (i) => (format >>> i) & 1;

  for (let i = 0; i <= 5; i++) {
    modules[8][i] = bit(14 - i);
    isFunc[8][i] = 1;
  }
  modules[8][7] = bit(8);
  isFunc[8][7] = 1;
  modules[8][8] = bit(7);
  isFunc[8][8] = 1;
  modules[7][8] = bit(6);
  isFunc[7][8] = 1;
  for (let i = 9; i <= 14; i++) {
    modules[14 - i][8] = bit(14 - i);
    isFunc[14 - i][8] = 1;
  }

  // Second copy
  for (let i = 0; i <= 6; i++) {
    modules[size - 1 - i][8] = bit(14 - i);
    isFunc[size - 1 - i][8] = 1;
  }
  for (let i = 7; i <= 14; i++) {
    modules[8][size - 15 + i] = bit(14 - i);
    isFunc[8][size - 15 + i] = 1;
  }
}

function drawVersionBits(modules, isFunc, size, version) {
  if (version < 7) return;
  const bits = computeVersionBits(version);
  for (let i = 0; i < 18; i++) {
    const bit = (bits >>> i) & 1;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    modules[b][a] = bit;
    isFunc[b][a] = 1;
    modules[a][b] = bit;
    isFunc[a][b] = 1;
  }
}

function maskCondition(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(modules, size) {
  let score = 0;

  // Rule 1: Runs of 5+ same color
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === modules[r][c - 1]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === modules[r - 1][c]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 3: Finder-like pattern
  const matchPat = (arr, start, pat) => {
    for (let i = 0; i < 11; i++) if (arr[start + i] !== pat[i]) return false;
    return true;
  };
  const patA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const patB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let r = 0; r < size; r++) {
    const row = modules[r];
    for (let c = 0; c <= size - 11; c++) {
      if (matchPat(row, c, patA) || matchPat(row, c, patB)) score += 40;
    }
  }
  const colArr = new Uint8Array(size);
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) colArr[r] = modules[r][c];
    for (let r = 0; r <= size - 11; r++) {
      if (matchPat(colArr, r, patA) || matchPat(colArr, r, patB)) score += 40;
    }
  }

  // Rule 4: Dark ratio
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) dark += modules[r][c];
  }
  const pct = (dark * 100) / (size * size);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  score += k * 10;

  return score;
}

export function generateQrMatrix(text) {
  const bytes = utf8Bytes(text);
  const version = pickVersion(bytes.length);
  const spec = VERSION_SPECS_M[version];
  const size = 17 + version * 4;
  const totalData = totalDataCodewords(spec);

  const dataCodewords = encodeDataCodewords(bytes, version, totalData);
  const allCodewords = buildFinalCodewords(dataCodewords, spec);

  const base = createMatrix(size);
  const isFunc = createMatrix(size);

  // Finder patterns
  placeFinder(base, isFunc, 0, 0, size);
  placeFinder(base, isFunc, 0, size - 7, size);
  placeFinder(base, isFunc, size - 7, 0, size);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0 ? 1 : 0;
    base[6][i] = dark;
    isFunc[6][i] = 1;
    base[i][6] = dark;
    isFunc[i][6] = 1;
  }

  // Alignment patterns
  const align = spec.align;
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const r = align[i];
      const c = align[j];
      if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) {
        continue;
      }
      placeAlignment(base, isFunc, r, c);
    }
  }

  // Dark module
  base[size - 8][8] = 1;
  isFunc[size - 8][8] = 1;

  // Reserve format info area
  drawFormatBits(base, isFunc, size, 0);
  drawVersionBits(base, isFunc, size, version);

  // Place data bits (zigzag upward/downward from bottom-right)
  let bitIndex = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--; // Skip vertical timing pattern
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const cc = col - dc;
        if (isFunc[row][cc]) continue;
        let dark = 0;
        if (bitIndex < totalBits) {
          dark = (allCodewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
          bitIndex++;
        }
        base[row][cc] = dark;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and choose lowest penalty score
  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = null;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row) => new Uint8Array(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskCondition(mask, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    drawFormatBits(candidate, isFunc, size, mask);
    const score = penaltyScore(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  return { size, version, mask: bestMask, modules: bestMatrix };
}

export function renderQrSvg(text, pxSize = 216, quietZone = 3, color = '#0B3B60') {
  const { size, modules } = generateQrMatrix(text);
  const viewSize = size + quietZone * 2;
  let path = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        path += `M${c + quietZone},${r + quietZone}h1v1h-1z`;
      }
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" ` +
    `width="${pxSize}" height="${pxSize}" role="img" aria-label="Código QR" shape-rendering="crispEdges">` +
    `<rect width="${viewSize}" height="${viewSize}" fill="#FFFFFF"/>` +
    `<path d="${path}" fill="${color}"/>` +
    `</svg>`
  );
}

export function drawQrToCanvas(canvas, text, label = 'Instituto Pediacrítica®') {
  const { size, modules } = generateQrMatrix(text);
  const quiet = 4;
  const totalModules = size + quiet * 2;
  const qrPixels = 520;
  const scale = qrPixels / totalModules;
  const width = 600;
  const height = 680;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top accent bar
  ctx.fillStyle = '#0B3B60';
  ctx.fillRect(0, 0, width, 12);

  // QR drawing
  const offsetX = Math.round((width - qrPixels) / 2);
  const offsetY = 44;
  ctx.fillStyle = '#0B3B60';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        ctx.fillRect(
          Math.floor(offsetX + (c + quiet) * scale),
          Math.floor(offsetY + (r + quiet) * scale),
          Math.ceil(scale),
          Math.ceil(scale)
        );
      }
    }
  }

  // Footer text
  ctx.fillStyle = '#0B3B60';
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, width / 2, 608);

  ctx.fillStyle = '#475569';
  ctx.font = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Escanea para guardar contacto y urgencias 24/7', width / 2, 642);
}
