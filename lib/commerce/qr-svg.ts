/**
 * Zero-Trust Local ISO/IEC 18004 QR Code SVG Generator (VULN-01 Remediation)
 * - Generates scannable QR codes 100% locally in memory (zero external network calls).
 * - Prevents leaking TOTP `otpauth://` secrets to third-party QR APIs (e.g. api.qrserver.com).
 * - Supports Byte Mode, ECC Level L, Versions 1 through 10 (up to 271 bytes).
 */

// Version 1..10 tables for ECC Level L:
// [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCodewordsGroup1, numBlocksGroup2, dataCodewordsGroup2]
const VERSION_L_SPECS: Array<[number, number, number, number, number, number]> = [
  [0, 0, 0, 0, 0, 0], // dummy 0
  [26, 7, 1, 19, 0, 0], // V1 (21x21) - max 17 bytes
  [44, 10, 1, 34, 0, 0], // V2 (25x25) - max 32 bytes
  [70, 15, 1, 55, 0, 0], // V3 (29x29) - max 53 bytes
  [100, 20, 1, 80, 0, 0], // V4 (33x33) - max 78 bytes
  [134, 26, 1, 108, 0, 0], // V5 (37x37) - max 106 bytes
  [172, 18, 2, 68, 0, 0], // V6 (41x41) - max 134 bytes
  [196, 20, 2, 78, 0, 0], // V7 (45x45) - max 154 bytes
  [242, 24, 2, 97, 0, 0], // V8 (49x49) - max 192 bytes
  [292, 30, 2, 116, 0, 0], // V9 (53x53) - max 230 bytes
  [346, 18, 2, 68, 2, 69], // V10 (57x57) - max 271 bytes
];

const ALIGNMENT_COORDS: number[][] = [
  [],
  [], // V1
  [6, 18], // V2
  [6, 22], // V3
  [6, 26], // V4
  [6, 30], // V5
  [6, 34], // V6
  [6, 22, 38], // V7
  [6, 24, 42], // V8
  [6, 26, 46], // V9
  [6, 28, 50], // V10
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]!;
      next[j + 1] ^= gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1]!, factor);
      }
    }
  }
  return rem;
}

function selectVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v++) {
    const spec = VERSION_L_SPECS[v]!;
    const totalDataCodewords = spec[2] * spec[3] + spec[4] * spec[5];
    const headerBits = v <= 9 ? 4 + 8 : 4 + 16;
    const maxBytes = Math.floor((totalDataCodewords * 8 - headerBits) / 8);
    if (byteLen <= maxBytes) return v;
  }
  throw new Error(`Payload demasiado largo para QR local (${byteLen} bytes).`);
}

function encodeDataCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const spec = VERSION_L_SPECS[version]!;
  const totalDataCodewords = spec[2] * spec[3] + spec[4] * spec[5];
  const bitCapacity = totalDataCodewords * 8;
  const bits: number[] = [];

  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100)
  pushBits(0b0100, 4);
  // Character count indicator (8 bits for V1..9, 16 bits for V10)
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  // Terminator (up to 4 zero bits)
  const term = Math.min(4, bitCapacity - bits.length);
  pushBits(0, term);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords = new Uint8Array(totalDataCodewords);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b]!;
    }
    codewords[i] = val;
  }

  // Pad codewords 0xEC, 0x11
  let padToggle = true;
  for (let i = byteCount; i < totalDataCodewords; i++) {
    codewords[i] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }

  // Split into blocks, compute RS EC, and interleave
  const ecLen = spec[1];
  const g1Blocks = spec[2];
  const g1DataLen = spec[3];
  const g2Blocks = spec[4];
  const g2DataLen = spec[5];

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < g1Blocks; i++) {
    const blk = codewords.slice(offset, offset + g1DataLen);
    offset += g1DataLen;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeRemainder(blk, ecLen));
  }
  for (let i = 0; i < g2Blocks; i++) {
    const blk = codewords.slice(offset, offset + g2DataLen);
    offset += g2DataLen;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeRemainder(blk, ecLen));
  }

  const finalBytes: number[] = [];
  const maxDataLen = Math.max(g1DataLen, g2DataLen);
  for (let col = 0; col < maxDataLen; col++) {
    for (const blk of dataBlocks) {
      if (col < blk.length) finalBytes.push(blk[col]!);
    }
  }
  for (let col = 0; col < ecLen; col++) {
    for (const blk of ecBlocks) {
      finalBytes.push(blk[col]!);
    }
  }

  return new Uint8Array(finalBytes);
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = selectVersion(bytes.length);
  const size = version * 4 + 17;
  const codewords = encodeDataCodewords(bytes, version);

  const modules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );

  const setFuncModule = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r]![c] = dark;
      isFunction[r]![c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = leftC + dc;
        const isBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFuncModule(r, c, !isBorder && (isOuter || isInner));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFuncModule(6, i, i % 2 === 0);
    setFuncModule(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const align = ALIGNMENT_COORDS[version]!;
  for (const ar of align) {
    for (const ac of align) {
      if (
        (ar === 6 && ac === 6) ||
        (ar === 6 && ac === size - 7) ||
        (ar === size - 7 && ac === 6)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFuncModule(ar + dr, ac + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format information areas & dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFuncModule(8, i, false);
      setFuncModule(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFuncModule(8, size - 1 - i, false);
    setFuncModule(size - 1 - i, 8, false);
  }
  setFuncModule(size - 8, 8, true); // Always dark module

  // Version info for V7..10
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const vBits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFuncModule(b, a, bit);
      setFuncModule(a, b, bit);
    }
  }

  // Place data bits in zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if (!isFunction[r]![c] && bitIdx < totalBits) {
          const byte = codewords[bitIdx >>> 3]!;
          const bit = ((byte >>> (7 - (bitIdx & 7))) & 1) !== 0;
          modules[r]![c] = bit;
          bitIdx++;
        }
      }
    }
  }

  // Apply Mask 0 ((r + c) % 2 === 0) and write format info for ECC Level L (01) + Mask 0 (000)
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunction[r]![c] && (r + c) % 2 === 0) {
        modules[r]![c] = !modules[r]![c];
      }
    }
  }

  // Format bits for ECC Level L (01) and Mask 0 (000) -> data = 0b01000
  const formatData = (0b01 << 3) | 0;
  let fRem = formatData;
  for (let i = 0; i < 10; i++) {
    fRem = (fRem << 1) ^ ((fRem >>> 9) * 0x537);
  }
  const formatBits = ((formatData << 10) | fRem) ^ 0x5412;
  const getFBit = (i: number) => ((formatBits >>> i) & 1) !== 0;

  for (let i = 0; i <= 5; i++) setFuncModule(8, i, getFBit(i));
  setFuncModule(8, 7, getFBit(6));
  setFuncModule(8, 8, getFBit(7));
  setFuncModule(7, 8, getFBit(8));
  for (let i = 9; i < 15; i++) setFuncModule(14 - i, 8, getFBit(i));

  for (let i = 0; i < 8; i++) setFuncModule(8, size - 1 - i, getFBit(i));
  for (let i = 8; i < 15; i++) setFuncModule(size - 15 + i, 8, getFBit(i));
  setFuncModule(size - 8, 8, true);

  return modules;
}

/**
 * Generates an inline SVG string and a safe `data:image/svg+xml;utf8,...` URI
 * for rendering in `<img src={...} />` without any external network call.
 */
export function generateLocalQrSvgDataUri(text: string, quietZone = 3): string {
  const matrix = generateQrMatrix(text);
  const size = matrix.length;
  const total = size + quietZone * 2;
  const rects: string[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r]![c]) {
        rects.push(
          `<rect x="${c + quietZone}" y="${r + quietZone}" width="1" height="1" fill="#0F172A"/>`,
        );
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#FFFFFF"/>${rects.join("")}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
