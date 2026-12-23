/**
 * 2D Sprite Normal Map generator (Sobel height-to-normal) &
 * real-time 2D point-light Lambert + Blinn-Phong preview renderer.
 */

import type { RawImageBuffer } from '../core/imageUtils.ts'

export type HeightSource = 'luminance' | 'alpha-bevel' | 'hybrid'

export interface NormalMapOptions {
  strength: number // 0.5 - 12
  blurRadius: number // 0 - 4
  heightSource: HeightSource
  invertX: boolean
  invertY: boolean // false = OpenGL (+Y up / Godot), true = DirectX (-Y)
  preserveAlpha: boolean
}

function boxBlur(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius <= 0) return src
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  const window = radius * 2 + 1

  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const xx = Math.max(0, Math.min(width - 1, x + k))
        sum += src[row + xx]
      }
      tmp[row + x] = sum / window
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const yy = Math.max(0, Math.min(height - 1, y + k))
        sum += tmp[yy * width + x]
      }
      out[y * width + x] = sum / window
    }
  }

  return out
}

function computeAlphaBevel(data: Uint8ClampedArray, width: number, height: number): Float32Array {
  const total = width * height
  const dist = new Float32Array(total)
  const maxDist = Math.max(4, Math.min(18, Math.round(Math.min(width, height) * 0.12)))

  for (let i = 0; i < total; i++) {
    dist[i] = data[i * 4 + 3] >= 128 ? maxDist : 0
  }

  // Two-pass Manhattan distance transform
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (dist[i] === 0) continue
      let best = dist[i]
      if (x > 0) best = Math.min(best, dist[i - 1] + 1)
      if (y > 0) best = Math.min(best, dist[i - width] + 1)
      dist[i] = best
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x
      if (dist[i] === 0) continue
      let best = dist[i]
      if (x + 1 < width) best = Math.min(best, dist[i + 1] + 1)
      if (y + 1 < height) best = Math.min(best, dist[i + width] + 1)
      dist[i] = best
    }
  }

  for (let i = 0; i < total; i++) {
    const t = Math.min(1, dist[i] / maxDist)
    // Smoothstep dome profile
    dist[i] = t * t * (3 - 2 * t)
  }
  return dist
}

export function generateNormalMap(source: RawImageBuffer, opts: NormalMapOptions): ImageData {
  const { width, height, data } = source
  const total = width * height
  const heightField = new Float32Array(total)

  const bevel = opts.heightSource !== 'luminance' ? computeAlphaBevel(data, width, height) : null

  for (let i = 0; i < total; i++) {
    const p = i * 4
    const alpha = data[p + 3] / 255
    const luma = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255
    if (opts.heightSource === 'luminance') {
      heightField[i] = luma * alpha
    } else if (opts.heightSource === 'alpha-bevel') {
      heightField[i] = bevel![i]
    } else {
      heightField[i] = bevel![i] * 0.65 + luma * alpha * 0.35
    }
  }

  const smooth = boxBlur(heightField, width, height, Math.max(0, Math.round(opts.blurRadius)))
  const out = new Uint8ClampedArray(total * 4)

  const sample = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(width - 1, x))
    const cy = Math.max(0, Math.min(height - 1, y))
    return smooth[cy * width + cx]
  }

  const xSign = opts.invertX ? -1 : 1
  const ySign = opts.invertY ? -1 : 1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const p = i * 4
      const alpha = data[p + 3]

      if (opts.preserveAlpha && alpha === 0) {
        out[p] = 128
        out[p + 1] = 128
        out[p + 2] = 255
        out[p + 3] = 0
        continue
      }

      const tl = sample(x - 1, y - 1)
      const t = sample(x, y - 1)
      const tr = sample(x + 1, y - 1)
      const l = sample(x - 1, y)
      const r = sample(x + 1, y)
      const bl = sample(x - 1, y + 1)
      const b = sample(x, y + 1)
      const br = sample(x + 1, y + 1)

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * opts.strength * xSign
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * opts.strength * ySign

      let nx = -dx
      let ny = -dy
      let nz = 1.0
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      nx /= len
      ny /= len
      nz /= len

      out[p] = Math.round((nx * 0.5 + 0.5) * 255)
      out[p + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      out[p + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      out[p + 3] = opts.preserveAlpha ? alpha : 255
    }
  }

  return new ImageData(out, width, height)
}

export interface PointLightOptions {
  lightX: number // 0 - 1 normalized
  lightY: number // 0 - 1 normalized
  lightZ: number // 0.1 - 1.5
  ambient: number // 0 - 1
  specular: number // 0 - 1
  lightColor: [number, number, number]
}

export function renderLitSprite(
  albedo: RawImageBuffer,
  normalMap: RawImageBuffer,
  light: PointLightOptions,
): ImageData {
  const { width, height } = albedo
  const out = new Uint8ClampedArray(width * height * 4)
  const aData = albedo.data
  const nData = normalMap.data
  const lr = light.lightColor[0] / 255
  const lg = light.lightColor[1] / 255
  const lb = light.lightColor[2] / 255

  for (let y = 0; y < height; y++) {
    const nyCoord = y / Math.max(1, height - 1)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const alpha = aData[i + 3]
      if (alpha === 0) {
        out[i + 3] = 0
        continue
      }

      const nx = (nData[i] / 255) * 2 - 1
      const ny = (nData[i + 1] / 255) * 2 - 1
      const nz = (nData[i + 2] / 255) * 2 - 1

      const lx = light.lightX - x / Math.max(1, width - 1)
      const ly = light.lightY - nyCoord
      const lz = light.lightZ
      const lLen = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1
      const dlx = lx / lLen
      const dly = ly / lLen
      const dlz = lz / lLen

      const ndotl = Math.max(0, nx * dlx + ny * dly + nz * dlz)
      // Halfway vector for Blinn-Phong (viewer at 0,0,1)
      const hx = dlx
      const hy = dly
      const hz = dlz + 1
      const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1
      const ndoth = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen)
      const spec = Math.pow(ndoth, 24) * light.specular * 255

      const diffuse = light.ambient + (1 - light.ambient) * ndotl
      out[i] = Math.min(255, Math.round(aData[i] * diffuse * lr + spec * lr))
      out[i + 1] = Math.min(255, Math.round(aData[i + 1] * diffuse * lg + spec * lg))
      out[i + 2] = Math.min(255, Math.round(aData[i + 2] * diffuse * lb + spec * lb))
      out[i + 3] = alpha
    }
  }

  return new ImageData(out, width, height)
}
