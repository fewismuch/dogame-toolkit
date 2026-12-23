/**
 * Pure-browser matting & background removal algorithms inspired by FrameRonin:
 * 1. Chroma Key / Flood-Fill Matting with Spill Suppression & Edge Erosion
 * 2. Double-Background Differential Alpha Matting (Black + White pair)
 */

import type { RawImageBuffer, RgbTuple } from '../core/imageUtils.ts'

export interface ChromaKeyOptions {
  keyColor: RgbTuple
  mode: 'flood' | 'global'
  tolerance: number // 0 - 160 Euclidean distance in RGB
  feather: number // 0 - 60 soft transition band
  spillSuppression: number // 0 - 100 (%)
  edgeErosion: number // 0 - 3 px
  hardAlpha: boolean // binarize alpha at 128 for crisp pixel art
}

export function chromaKeyMatte(source: RawImageBuffer, opts: ChromaKeyOptions): ImageData {
  const { width, height } = source
  const data = new Uint8ClampedArray(source.data)
  const total = width * height
  const [kr, kg, kb] = opts.keyColor
  const tol = Math.max(0, opts.tolerance)
  const feather = Math.max(0, opts.feather)
  const maxDist = tol + feather

  const colorDist = (p: number) => {
    const dr = data[p] - kr
    const dg = data[p + 1] - kg
    const db = data[p + 2] - kb
    return Math.sqrt(dr * dr + dg * dg + db * db)
  }

  if (opts.mode === 'flood') {
    const visited = new Uint8Array(total)
    const queue = new Int32Array(total)
    let head = 0
    let tail = 0

    const enqueue = (idx: number) => {
      if (visited[idx]) return
      const p = idx * 4
      if (data[p + 3] === 0 || colorDist(p) <= maxDist) {
        visited[idx] = 1
        queue[tail++] = idx
      }
    }

    for (let x = 0; x < width; x++) {
      enqueue(x)
      enqueue((height - 1) * width + x)
    }
    for (let y = 0; y < height; y++) {
      enqueue(y * width)
      enqueue(y * width + width - 1)
    }

    while (head < tail) {
      const idx = queue[head++]
      const p = idx * 4
      const d = colorDist(p)
      if (d <= tol) {
        data[p + 3] = 0
      } else if (feather > 0 && d < maxDist) {
        const factor = (d - tol) / feather
        data[p + 3] = Math.round(data[p + 3] * factor)
      }
      const x = idx % width
      const y = (idx / width) | 0
      if (x > 0) enqueue(idx - 1)
      if (x + 1 < width) enqueue(idx + 1)
      if (y > 0) enqueue(idx - width)
      if (y + 1 < height) enqueue(idx + width)
    }
  } else {
    for (let i = 0; i < total; i++) {
      const p = i * 4
      if (data[p + 3] === 0) continue
      const d = colorDist(p)
      if (d <= tol) {
        data[p + 3] = 0
      } else if (feather > 0 && d < maxDist) {
        const factor = (d - tol) / feather
        data[p + 3] = Math.round(data[p + 3] * factor)
      }
    }
  }

  // Spill suppression (green / blue / red dominant key color despill)
  if (opts.spillSuppression > 0) {
    const strength = Math.min(1, opts.spillSuppression / 100)
    const dominantChannel =
      kg >= kr && kg >= kb ? 1 : kb >= kr && kb >= kg ? 2 : 0

    for (let i = 0; i < total; i++) {
      const p = i * 4
      if (data[p + 3] === 0) continue
      const r = data[p]
      const g = data[p + 1]
      const b = data[p + 2]
      if (dominantChannel === 1) {
        const avgOther = (r + b) * 0.5
        if (g > avgOther) {
          data[p + 1] = Math.round(g - (g - avgOther) * strength)
        }
      } else if (dominantChannel === 2) {
        const avgOther = (r + g) * 0.5
        if (b > avgOther) {
          data[p + 2] = Math.round(b - (b - avgOther) * strength)
        }
      } else {
        const avgOther = (g + b) * 0.5
        if (r > avgOther) {
          data[p] = Math.round(r - (r - avgOther) * strength)
        }
      }
    }
  }

  // Edge erosion (shrinks alpha halo by N pixels)
  if (opts.edgeErosion > 0) {
    const passes = Math.min(3, Math.floor(opts.edgeErosion))
    let alphaBuf = new Uint8ClampedArray(total)
    for (let i = 0; i < total; i++) alphaBuf[i] = data[i * 4 + 3]

    for (let pass = 0; pass < passes; pass++) {
      const next = new Uint8ClampedArray(alphaBuf)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x
          let minA = alphaBuf[i]
          if (x > 0 && alphaBuf[i - 1] < minA) minA = alphaBuf[i - 1]
          if (x + 1 < width && alphaBuf[i + 1] < minA) minA = alphaBuf[i + 1]
          if (y > 0 && alphaBuf[i - width] < minA) minA = alphaBuf[i - width]
          if (y + 1 < height && alphaBuf[i + width] < minA) minA = alphaBuf[i + width]
          next[i] = minA
        }
      }
      alphaBuf = next
    }

    for (let i = 0; i < total; i++) {
      data[i * 4 + 3] = alphaBuf[i]
    }
  }

  // Optional hard alpha threshold (pixel-art crisp edges)
  if (opts.hardAlpha) {
    for (let i = 0; i < total; i++) {
      const p = i * 4
      if (data[p + 3] < 128) {
        data[p] = 0
        data[p + 1] = 0
        data[p + 2] = 0
        data[p + 3] = 0
      } else {
        data[p + 3] = 255
      }
    }
  } else {
    for (let i = 0; i < total; i++) {
      const p = i * 4
      if (data[p + 3] === 0) {
        data[p] = 0
        data[p + 1] = 0
        data[p + 2] = 0
      }
    }
  }

  return new ImageData(data, width, height)
}

export interface DoubleBackgroundOptions {
  noiseFloor: number // 0 - 30 (alpha values below this become 0)
  hardAlpha: boolean
}

/**
 * Exact differential alpha matting from a black-background + white-background render pair.
 * Given C_black = alpha * F and C_white = alpha * F + (1 - alpha) * 255:
 *   alpha = 1 - mean(C_white - C_black) / 255
 *   F = C_black / alpha
 */
export function doubleBackgroundMatte(
  blackBg: RawImageBuffer,
  whiteBg: RawImageBuffer,
  opts: DoubleBackgroundOptions = { noiseFloor: 6, hardAlpha: false },
): ImageData {
  if (blackBg.width !== whiteBg.width || blackBg.height !== whiteBg.height) {
    throw new Error(
      `黑底图（${blackBg.width}×${blackBg.height}）与白底图（${whiteBg.width}×${whiteBg.height}）尺寸不一致，请上传分辨率相同的配对图像。`,
    )
  }

  const { width, height } = blackBg
  const out = new Uint8ClampedArray(width * height * 4)
  const bData = blackBg.data
  const wData = whiteBg.data
  const total = width * height

  for (let i = 0; i < total; i++) {
    const p = i * 4
    const diffR = wData[p] - bData[p]
    const diffG = wData[p + 1] - bData[p + 1]
    const diffB = wData[p + 2] - bData[p + 2]
    const avgDiff = (diffR + diffG + diffB) / 3
    let alpha = 1 - avgDiff / 255
    alpha = Math.max(0, Math.min(1, alpha))

    const alphaByte = Math.round(alpha * 255)
    if (alphaByte <= opts.noiseFloor) {
      out[p] = 0
      out[p + 1] = 0
      out[p + 2] = 0
      out[p + 3] = 0
      continue
    }

    const finalAlpha = opts.hardAlpha ? (alphaByte >= 128 ? 255 : 0) : alphaByte
    if (finalAlpha === 0) {
      out[p + 3] = 0
      continue
    }

    const invA = 1 / Math.max(alpha, 0.02)
    out[p] = Math.max(0, Math.min(255, Math.round(bData[p] * invA)))
    out[p + 1] = Math.max(0, Math.min(255, Math.round(bData[p + 1] * invA)))
    out[p + 2] = Math.max(0, Math.min(255, Math.round(bData[p + 2] * invA)))
    out[p + 3] = finalAlpha
  }

  return new ImageData(out, width, height)
}
