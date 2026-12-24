/**
 * Pure-TypeScript GIF89a encoder with exact 1-bit alpha transparency and
 * per-frame Disposal Method 2 (restore to background) so animated pixel-art
 * VFX export with a true transparent background and zero green-screen halos.
 */

export interface GifEncodeFrameInput {
  imageData: ImageData
  delayMs: number
}

export interface GifEncodeOptions {
  width: number
  height: number
  transparent: boolean
  /** Pixels with alpha < alphaThreshold become transparent (default: 128). */
  alphaThreshold?: number
  /** Loop count: 0 = infinite (default: 0). */
  repeat?: number
}

function buildPalette(
  frames: GifEncodeFrameInput[],
  transparent: boolean,
  alphaThreshold: number,
): {
  palette: Uint8Array
  lookup: (r: number, g: number, b: number) => number
} {
  const maxColors = transparent ? 255 : 256
  const startIndex = transparent ? 1 : 0
  const palette = new Uint8Array(256 * 3)

  // First pass: check if exact opaque colors fit within maxColors (lossless for pixel art)
  const exactMap = new Map<number, number>()
  let overflow = false

  for (const { imageData } of frames) {
    const d = imageData.data
    for (let i = 0; i < d.length; i += 4) {
      if (transparent && d[i + 3] < alphaThreshold) continue
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
      if (!exactMap.has(key)) {
        if (exactMap.size >= maxColors) {
          overflow = true
          break
        }
        const idx = startIndex + exactMap.size
        exactMap.set(key, idx)
        palette[idx * 3] = d[i]
        palette[idx * 3 + 1] = d[i + 1]
        palette[idx * 3 + 2] = d[i + 2]
      }
    }
    if (overflow) break
  }

  if (!overflow) {
    return {
      palette,
      lookup: (r, g, b) => exactMap.get((r << 16) | (g << 8) | b) ?? startIndex,
    }
  }

  // Fallback for >255 colors: 5-5-5 bit popularity histogram with weighted centroids
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>()
  for (const { imageData } of frames) {
    const d = imageData.data
    for (let i = 0; i < d.length; i += 4) {
      if (transparent && d[i + 3] < alphaThreshold) continue
      const r = d[i]
      const g = d[i + 1]
      const b = d[i + 2]
      const bKey = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
      const entry = buckets.get(bKey)
      if (entry) {
        entry.r += r
        entry.g += g
        entry.b += b
        entry.count += 1
      } else {
        buckets.set(bKey, { r, g, b, count: 1 })
      }
    }
  }

  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, maxColors)
  const palLen = sorted.length
  for (let i = 0; i < palLen; i++) {
    const entry = sorted[i]
    const idx = startIndex + i
    palette[idx * 3] = Math.round(entry.r / entry.count)
    palette[idx * 3 + 1] = Math.round(entry.g / entry.count)
    palette[idx * 3 + 2] = Math.round(entry.b / entry.count)
  }

  const cache = new Map<number, number>()
  const lookup = (r: number, g: number, b: number): number => {
    const key = (r << 16) | (g << 8) | b
    const hit = cache.get(key)
    if (hit !== undefined) return hit
    let bestIdx = startIndex
    let bestDist = Infinity
    for (let i = 0; i < palLen; i++) {
      const idx = startIndex + i
      const dr = r - palette[idx * 3]
      const dg = g - palette[idx * 3 + 1]
      const db = b - palette[idx * 3 + 2]
      const dist = dr * dr + dg * dg + db * db
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = idx
        if (dist === 0) break
      }
    }
    cache.set(key, bestIdx)
    return bestIdx
  }

  return { palette, lookup }
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize
  const eoiCode = clearCode + 1

  const subBlocks: number[] = []
  const blockBuf = new Uint8Array(255)
  let blockLen = 0

  let bitBuf = 0
  let bitCount = 0

  const flushByte = (byte: number) => {
    blockBuf[blockLen++] = byte
    if (blockLen === 255) {
      subBlocks.push(255)
      for (let i = 0; i < 255; i++) subBlocks.push(blockBuf[i])
      blockLen = 0
    }
  }

  const emitCode = (code: number, codeSize: number) => {
    bitBuf |= code << bitCount
    bitCount += codeSize
    while (bitCount >= 8) {
      flushByte(bitBuf & 0xff)
      bitBuf >>= 8
      bitCount -= 8
    }
  }

  const dict = new Map<number, number>()
  let codeSize = minCodeSize + 1
  let nextCode = eoiCode + 1

  emitCode(clearCode, codeSize)

  if (indices.length > 0) {
    let prefix = indices[0]
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i]
      const key = (prefix << 8) | k
      const hit = dict.get(key)
      if (hit !== undefined) {
        prefix = hit
      } else {
        emitCode(prefix, codeSize)
        if (nextCode < 4096) {
          dict.set(key, nextCode)
          nextCode++
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++
          }
        } else {
          emitCode(clearCode, codeSize)
          dict.clear()
          codeSize = minCodeSize + 1
          nextCode = eoiCode + 1
        }
        prefix = k
      }
    }
    emitCode(prefix, codeSize)
  }

  emitCode(eoiCode, codeSize)
  if (bitCount > 0) {
    flushByte(bitBuf & 0xff)
  }
  if (blockLen > 0) {
    subBlocks.push(blockLen)
    for (let i = 0; i < blockLen; i++) subBlocks.push(blockBuf[i])
  }
  subBlocks.push(0) // Block terminator
  return subBlocks
}

export function encodeTransparentGif(
  frames: GifEncodeFrameInput[],
  options: GifEncodeOptions,
): Blob {
  if (!frames.length) {
    throw new Error('没有可供编码的 GIF 帧。')
  }

  const { width, height, transparent } = options
  const alphaThreshold = options.alphaThreshold ?? 128
  const repeat = options.repeat ?? 0

  const { palette, lookup } = buildPalette(frames, transparent, alphaThreshold)
  const out: number[] = []

  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i))
  }
  const pushU16 = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff)
  }

  // Header
  pushStr('GIF89a')

  // Logical Screen Descriptor (256-entry Global Color Table: 0xf7)
  pushU16(width)
  pushU16(height)
  out.push(0xf7, 0x00, 0x00)

  // Global Color Table (768 bytes)
  for (let i = 0; i < palette.length; i++) {
    out.push(palette[i])
  }

  // NETSCAPE2.0 Application Extension (looping)
  out.push(0x21, 0xff, 0x0b)
  pushStr('NETSCAPE2.0')
  out.push(0x03, 0x01)
  pushU16(repeat)
  out.push(0x00)

  const minCodeSize = 8
  const pixelCount = width * height
  const indices = new Uint8Array(pixelCount)

  for (const frame of frames) {
    const d = frame.imageData.data
    for (let p = 0; p < pixelCount; p++) {
      const off = p * 4
      if (transparent && d[off + 3] < alphaThreshold) {
        indices[p] = 0
      } else {
        indices[p] = lookup(d[off], d[off + 1], d[off + 2])
      }
    }

    const delayCs = Math.max(2, Math.round(frame.delayMs / 10))

    // Graphic Control Extension: Disposal Method 2 (restore to background) + optional transparency
    out.push(0x21, 0xf9, 0x04)
    out.push(transparent ? 0x09 : 0x08)
    pushU16(delayCs)
    out.push(0x00, 0x00)

    // Image Descriptor
    out.push(0x2c)
    pushU16(0)
    pushU16(0)
    pushU16(width)
    pushU16(height)
    out.push(0x00)

    // LZW Image Data
    out.push(minCodeSize)
    const encoded = lzwEncode(indices, minCodeSize)
    for (let i = 0; i < encoded.length; i++) {
      out.push(encoded[i])
    }
  }

  // Trailer
  out.push(0x3b)

  return new Blob([new Uint8Array(out)], { type: 'image/gif' })
}
