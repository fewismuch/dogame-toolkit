/**
 * OKLab k-means pixel-art color reduction.
 * Migrated & typed from godot-scene-weaver/js/reduce-colors.js:
 * - Clusters in OKLab with chroma weighted x1.6 so vivid accents survive
 * - Unique colors weighted by sqrt(count)
 * - Palette color = pixel-count-weighted mean of original RGB in each cluster
 * - Optional 1-pass isolated-pixel cleanup
 * - Transparent pixels (alpha === 0) are ignored and preserved
 */

const LIN = new Float64Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

const CHROMA_W = 1.6

function toLabW(r: number, g: number, b: number): [number, number, number] {
  const lr = LIN[r]
  const lg = LIN[g]
  const lb = LIN[b]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * CHROMA_W,
    (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s) * CHROMA_W,
  ]
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function kmeans(
  pts: Float64Array,
  weights: Float64Array,
  targetK: number,
  iters: number,
  rand: () => number,
): { labels: Int32Array; k: number } {
  const n = pts.length / 3
  const k = Math.max(1, Math.min(targetK, n))
  const centers = new Float64Array(k * 3)
  const d2 = new Float64Array(n).fill(Infinity)

  let first = 0
  for (let i = 1; i < n; i++) {
    if (weights[i] > weights[first]) first = i
  }
  centers.set(pts.subarray(first * 3, first * 3 + 3), 0)

  for (let c = 1; c < k; c++) {
    let sum = 0
    const prevQ = (c - 1) * 3
    for (let i = 0; i < n; i++) {
      const p = i * 3
      const dx = pts[p] - centers[prevQ]
      const dy = pts[p + 1] - centers[prevQ + 1]
      const dz = pts[p + 2] - centers[prevQ + 2]
      const d = dx * dx + dy * dy + dz * dz
      if (d < d2[i]) d2[i] = d
      sum += d2[i] * weights[i]
    }
    let r = rand() * sum
    let pick = n - 1
    for (let i = 0; i < n; i++) {
      r -= d2[i] * weights[i]
      if (r <= 0) {
        pick = i
        break
      }
    }
    centers.set(pts.subarray(pick * 3, pick * 3 + 3), c * 3)
  }

  const labels = new Int32Array(n)
  for (let it = 0; it < iters; it++) {
    let moved = 0
    for (let i = 0; i < n; i++) {
      const p = i * 3
      let best = 0
      let bestDist = Infinity
      for (let c = 0; c < k; c++) {
        const q = c * 3
        const dx = pts[p] - centers[q]
        const dy = pts[p + 1] - centers[q + 1]
        const dz = pts[p + 2] - centers[q + 2]
        const d = dx * dx + dy * dy + dz * dz
        if (d < bestDist) {
          bestDist = d
          best = c
        }
      }
      if (labels[i] !== best) {
        labels[i] = best
        moved++
      }
    }

    const sums = new Float64Array(k * 3)
    const wSums = new Float64Array(k)
    for (let i = 0; i < n; i++) {
      const c = labels[i]
      const p = i * 3
      const wi = weights[i]
      sums[c * 3] += pts[p] * wi
      sums[c * 3 + 1] += pts[p + 1] * wi
      sums[c * 3 + 2] += pts[p + 2] * wi
      wSums[c] += wi
    }
    for (let c = 0; c < k; c++) {
      if (wSums[c] > 0) {
        centers[c * 3] = sums[c * 3] / wSums[c]
        centers[c * 3 + 1] = sums[c * 3 + 1] / wSums[c]
        centers[c * 3 + 2] = sums[c * 3 + 2] / wSums[c]
      }
    }
    if (it > 0 && moved === 0) break
  }

  return { labels, k }
}

export interface RawImageBuffer {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface ReduceColorsOptions {
  iterations?: number
  cleanup?: boolean
}

export interface ReduceColorsResult {
  imageData: ImageData
  palette: string[]
  uniqueInputColors: number
}

export function reduceColors(
  imageData: RawImageBuffer,
  nColors: number,
  opts: ReduceColorsOptions = {},
): ReduceColorsResult {
  const iters = opts.iterations ?? 30
  const cleanup = opts.cleanup !== false
  const { width, height, data } = imageData
  const totalPixels = width * height

  const map = new Map<number, number>()
  const pixU = new Int32Array(totalPixels).fill(-1)
  const uRGB: number[] = []
  const uCnt: number[] = []

  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4
    if (data[o + 3] === 0) continue
    const key = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2]
    let u = map.get(key)
    if (u === undefined) {
      u = uCnt.length
      map.set(key, u)
      uRGB.push(key)
      uCnt.push(0)
    }
    uCnt[u]++
    pixU[i] = u
  }

  const nu = uCnt.length
  if (nu === 0) {
    return {
      imageData: new ImageData(new Uint8ClampedArray(data), width, height),
      palette: [],
      uniqueInputColors: 0,
    }
  }

  const pts = new Float64Array(nu * 3)
  const w = new Float64Array(nu)
  for (let u = 0; u < nu; u++) {
    const c = uRGB[u]
    const lab = toLabW(c >> 16, (c >> 8) & 255, c & 255)
    pts[u * 3] = lab[0]
    pts[u * 3 + 1] = lab[1]
    pts[u * 3 + 2] = lab[2]
    w[u] = Math.sqrt(uCnt[u])
  }

  const { labels, k } = kmeans(pts, w, nColors, iters, mulberry32(12345))

  const acc = new Float64Array(k * 4)
  for (let u = 0; u < nu; u++) {
    const c = labels[u]
    const col = uRGB[u]
    const n = uCnt[u]
    acc[c * 4] += (col >> 16) * n
    acc[c * 4 + 1] += ((col >> 8) & 255) * n
    acc[c * 4 + 2] += (col & 255) * n
    acc[c * 4 + 3] += n
  }

  const pal: [number, number, number][] = []
  for (let c = 0; c < k; c++) {
    const n = acc[c * 4 + 3] || 1
    pal.push([
      Math.round(acc[c * 4] / n),
      Math.round(acc[c * 4 + 1] / n),
      Math.round(acc[c * 4 + 2] / n),
    ])
  }

  let idx = new Int32Array(totalPixels)
  for (let i = 0; i < totalPixels; i++) {
    idx[i] = pixU[i] < 0 ? -1 : labels[pixU[i]]
  }

  if (cleanup) {
    const out = idx.slice()
    const cnt = new Int32Array(k)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        const me = idx[i]
        if (me < 0) continue
        let same = false
        const seen: number[] = []
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const xx = Math.min(width - 1, Math.max(0, x + dx))
            const yy = Math.min(height - 1, Math.max(0, y + dy))
            const v = idx[yy * width + xx]
            if (v === me) same = true
            if (v >= 0) {
              if (cnt[v] === 0) seen.push(v)
              cnt[v]++
            }
          }
        }
        if (!same && seen.length) {
          let best = seen[0]
          for (const v of seen) {
            if (cnt[v] > cnt[best]) best = v
          }
          out[i] = best
        }
        for (const v of seen) cnt[v] = 0
      }
    }
    idx = out
  }

  const outData = new Uint8ClampedArray(data.length)
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4
    const c = idx[i]
    if (c < 0) {
      outData[o + 3] = 0
      continue
    }
    outData[o] = pal[c][0]
    outData[o + 1] = pal[c][1]
    outData[o + 2] = pal[c][2]
    outData[o + 3] = data[o + 3]
  }

  // Sort palette by perceived luminance for cleaner display
  const palette = pal
    .slice()
    .sort(
      (a, b) =>
        0.2126 * a[0] +
        0.7152 * a[1] +
        0.0722 * a[2] -
        (0.2126 * b[0] + 0.7152 * b[1] + 0.0722 * b[2]),
    )
    .map((p) => '#' + p.map((v) => v.toString(16).padStart(2, '0')).join(''))

  return {
    imageData: new ImageData(outData, width, height),
    palette,
    uniqueInputColors: nu,
  }
}

export function buildGimpPalette(palette: string[], name = 'DoGame Palette'): string {
  const lines = ['GIMP Palette', `Name: ${name}`, 'Columns: 8', '#']
  for (const hex of palette) {
    const r = Number.parseInt(hex.slice(1, 3), 16)
    const g = Number.parseInt(hex.slice(3, 5), 16)
    const b = Number.parseInt(hex.slice(5, 7), 16)
    lines.push(
      `${String(r).padStart(3, ' ')} ${String(g).padStart(3, ' ')} ${String(b).padStart(3, ' ')}\t${hex.toUpperCase()}`,
    )
  }
  return `${lines.join('\n')}\n`
}

export function renderPaletteStripCanvas(palette: string[], swatchSize = 32): HTMLCanvasElement {
  const cols = Math.min(8, Math.max(1, palette.length))
  const rows = Math.max(1, Math.ceil(palette.length / cols))
  const canvas = document.createElement('canvas')
  canvas.width = cols * swatchSize
  canvas.height = rows * swatchSize
  const ctx = canvas.getContext('2d')!
  palette.forEach((hex, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    ctx.fillStyle = hex
    ctx.fillRect(col * swatchSize, row * swatchSize, swatchSize, swatchSize)
  })
  return canvas
}
