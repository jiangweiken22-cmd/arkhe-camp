/**
 * 零外部依赖的确定性内联 SVG 二维码编码器（QR Code Model 2, Version 3 / 29×29, Level L）。
 * 支持最多 53 字节 UTF-8 URL；超长链接自动升级到 Version 6 (41×41, 134 bytes)。
 * 严格遵循 ISO/IEC 18004 字节模式、GF(256) Reed-Solomon 纠错、掩码 0 与格式信息。
 */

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
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  alignment: number[];
}

// Level L specs (Version 3: 55 codewords / 1 block; Version 6: 136 codewords / 2 blocks)
const QR_SPECS: QrVersionSpec[] = [
  { version: 3, size: 29, dataCodewords: 55, ecPerBlock: 15, blocks: 1, alignment: [22] },
  { version: 6, size: 41, dataCodewords: 136, ecPerBlock: 18, blocks: 2, alignment: [6, 34] },
];

export function buildQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = bytes.length <= 53 ? QR_SPECS[0] : QR_SPECS[1];
  const payload = bytes.slice(0, spec.dataCodewords - 2);

  // 构造比特流：mode 0100 (byte) + 8-bit length + bytes + terminator + padding
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = spec.dataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx += 1;
  }

  const dataWords = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < spec.dataCodewords; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    dataWords[i] = v;
  }

  // 分块计算 Reed-Solomon ECC 并交错输出
  const blockDataLen = Math.floor(spec.dataCodewords / spec.blocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataWords.slice(b * blockDataLen, (b + 1) * blockDataLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }

  const finalBits: number[] = [];
  for (let i = 0; i < blockDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      for (let bit = 7; bit >= 0; bit--) finalBits.push((dataBlocks[b][i] >> bit) & 1);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      for (let bit = 7; bit >= 0; bit--) finalBits.push((ecBlocks[b][i] >> bit) & 1);
    }
  }

  const N = spec.size;
  const grid: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const reserved: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  const setModule = (r: number, c: number, dark: boolean, isFunc = true) => {
    if (r < 0 || r >= N || c < 0 || c >= N) return;
    grid[r][c] = dark;
    if (isFunc) reserved[r][c] = true;
  };

  // Finder patterns + separators
  const placeFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inOuter &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(rr, cc, dark, true);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, N - 7);
  placeFinder(N - 7, 0);

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Alignment patterns
  for (const ar of spec.alignment) {
    for (const ac of spec.alignment) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(ar + dr, ac + dc, dark, true);
        }
      }
    }
  }

  // Reserve format info areas & dark module
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = N - 8; i < N; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  setModule(N - 8, 8, true, true);

  // Place data bits with mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  let upward = true;
  for (let col = N - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < N; step++) {
      const row = upward ? N - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[row][c]) continue;
        const rawBit = bitIdx < finalBits.length ? finalBits[bitIdx] : 0;
        bitIdx += 1;
        const masked = (row + c) % 2 === 0 ? rawBit ^ 1 : rawBit;
        grid[row][c] = masked === 1;
      }
    }
    upward = !upward;
  }

  // Format info for Level L (01) + Mask 0 (000) -> 0b111011111000100 = 0x77C4
  const formatBits = 0x77c4;
  const fBit = (i: number) => ((formatBits >> i) & 1) === 1;
  const topLeftCoords: Array<[number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = topLeftCoords[i];
    grid[r][c] = fBit(14 - i);
  }
  for (let i = 0; i < 7; i++) {
    grid[N - 1 - i][8] = fBit(14 - i);
  }
  for (let i = 0; i < 8; i++) {
    grid[8][N - 8 + i] = fBit(7 - i);
  }

  return grid;
}
