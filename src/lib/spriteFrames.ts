/**
 * Unified Sprite Frame Sequence pipeline inspired by FrameRonin:
 * - Slice Sprite Sheet -> Frames (N x M grid with optional margin & gap)
 * - Decode animated GIF -> Frames (gifuct-js with proper disposal handling)
 * - Extract Video -> Frames (HTML5 <video> + <canvas> range & FPS sampling)
 * - Multi-image PNG batch -> Frames
 * - Re-pack Frames -> Sprite Sheet PNG + Godot/Generic JSON Atlas
 * - Encode Frames -> Animated GIF (gif.js with inline Blob Worker)
 * - Export Frames -> ZIP archive (jszip)
 */

import GIF from 'gif.js'
import gifWorkerCode from 'gif.js/dist/gif.worker.js?raw'
import { decompressFrames, parseGIF } from 'gifuct-js'
import JSZip from 'jszip'
import { encodeTransparentGif } from './gifEncoder.ts'
import { chromaKeyMatte } from './matting.ts'
import type { ChromaKeyOptions } from './matting.ts'

export interface SpriteFrame {
  id: string
  canvas: HTMLCanvasElement
  previewUrl: string
  width: number
  height: number
  delayMs: number
  enabled: boolean
  label: string
}

let frameCounter = 0
function nextFrameId(): string {
  frameCounter += 1
  return `frame-${Date.now().toString(36)}-${frameCounter}`
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG 导出失败'))),
      'image/png',
    )
  })
}

export function loadImageElement(file: File): Promise<{ image: HTMLImageElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve({ image: img, url })
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`无法解码图像：${file.name}`))
    }
    img.src = url
  })
}

export function sliceSpritesheetToFrames(
  image: HTMLImageElement,
  cols: number,
  rows: number,
  options: { marginX?: number; marginY?: number; gapX?: number; gapY?: number; fps?: number } = {},
): SpriteFrame[] {
  const marginX = options.marginX ?? 0
  const marginY = options.marginY ?? 0
  const gapX = options.gapX ?? 0
  const gapY = options.gapY ?? 0
  const delayMs = Math.round(1000 / Math.max(1, options.fps ?? 12))

  const cellW = Math.floor((image.naturalWidth - marginX * 2 - gapX * (cols - 1)) / cols)
  const cellH = Math.floor((image.naturalHeight - marginY * 2 - gapY * (rows - 1)) / rows)
  if (cellW < 1 || cellH < 1) {
    throw new Error('切分后的单帧尺寸小于 1px，请检查行列数或边距。')
  }

  const frames: SpriteFrame[] = []
  let idx = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      idx += 1
      const canvas = document.createElement('canvas')
      canvas.width = cellW
      canvas.height = cellH
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      const sx = marginX + c * (cellW + gapX)
      const sy = marginY + r * (cellH + gapY)
      ctx.drawImage(image, sx, sy, cellW, cellH, 0, 0, cellW, cellH)
      frames.push({
        id: nextFrameId(),
        canvas,
        previewUrl: canvas.toDataURL('image/png'),
        width: cellW,
        height: cellH,
        delayMs,
        enabled: true,
        label: `R${r + 1}C${c + 1} (#${idx})`,
      })
    }
  }
  return frames
}

export async function decodeGifToFrames(file: File): Promise<SpriteFrame[]> {
  const buffer = await file.arrayBuffer()
  const parsed = parseGIF(buffer)
  const rawFrames = decompressFrames(parsed, true)
  if (!rawFrames.length) {
    throw new Error('该 GIF 未包含可解析的动画帧。')
  }

  const width = parsed.lsd.width
  const height = parsed.lsd.height

  const compCanvas = document.createElement('canvas')
  compCanvas.width = width
  compCanvas.height = height
  const compCtx = compCanvas.getContext('2d', { willReadFrequently: true })!

  const patchCanvas = document.createElement('canvas')
  const patchCtx = patchCanvas.getContext('2d')!

  const frames: SpriteFrame[] = []
  let previousSnapshot: ImageData | null = null

  for (let i = 0; i < rawFrames.length; i++) {
    const f = rawFrames[i]
    const { dims, patch, delay, disposalType } = f

    if (disposalType === 3) {
      previousSnapshot = compCtx.getImageData(0, 0, width, height)
    }

    patchCanvas.width = dims.width
    patchCanvas.height = dims.height
    const patchData = new ImageData(new Uint8ClampedArray(patch), dims.width, dims.height)
    patchCtx.putImageData(patchData, 0, 0)
    compCtx.drawImage(patchCanvas, dims.left, dims.top)

    const frameCanvas = document.createElement('canvas')
    frameCanvas.width = width
    frameCanvas.height = height
    frameCanvas.getContext('2d')!.drawImage(compCanvas, 0, 0)

    frames.push({
      id: nextFrameId(),
      canvas: frameCanvas,
      previewUrl: frameCanvas.toDataURL('image/png'),
      width,
      height,
      delayMs: Math.max(20, delay || 100),
      enabled: true,
      label: `GIF #${i + 1}`,
    })

    if (disposalType === 2) {
      compCtx.clearRect(dims.left, dims.top, dims.width, dims.height)
    } else if (disposalType === 3 && previousSnapshot) {
      compCtx.putImageData(previousSnapshot, 0, 0)
    }
  }

  return frames
}

export interface VideoExtractOptions {
  startSec: number
  endSec: number
  fps: number
  maxFrames: number
  targetWidth?: number
  chromaKey?: ChromaKeyOptions | null
  onProgress?: (current: number, total: number) => void
}

export async function extractFramesFromVideo(
  file: File,
  options: VideoExtractOptions,
): Promise<SpriteFrame[]> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error('无法读取该视频文件，请确认格式为浏览器支持的 MP4 / WebM。'))
    })

    const duration = Number.isFinite(video.duration) ? video.duration : 0
    if (duration <= 0) throw new Error('视频时长无效。')

    const start = Math.max(0, Math.min(options.startSec, duration))
    const end = Math.max(start, Math.min(options.endSec > 0 ? options.endSec : duration, duration))
    const span = Math.max(0.01, end - start)
    const fps = Math.max(1, Math.min(60, options.fps))
    const rawCount = Math.max(1, Math.floor(span * fps) + 1)
    const count = Math.min(options.maxFrames, rawCount)
    const step = count > 1 ? span / (count - 1) : 0

    const srcW = video.videoWidth
    const srcH = video.videoHeight
    const outW = options.targetWidth && options.targetWidth > 0 ? Math.min(srcW, options.targetWidth) : srcW
    const outH = Math.max(1, Math.round((srcH * outW) / srcW))
    const delayMs = Math.round(1000 / fps)

    const frames: SpriteFrame[] = []

    const seekTo = (time: number) =>
      new Promise<void>((resolve) => {
        const clamped = Math.min(duration - 0.001, Math.max(0, time))
        if (Math.abs(video.currentTime - clamped) < 0.002 && video.readyState >= 2) {
          resolve()
          return
        }
        const handler = () => {
          video.removeEventListener('seeked', handler)
          resolve()
        }
        video.addEventListener('seeked', handler)
        video.currentTime = clamped
      })

    for (let i = 0; i < count; i++) {
      const t = start + i * step
      await seekTo(t)
      const canvas = document.createElement('canvas')
      canvas.width = outW
      canvas.height = outH
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(video, 0, 0, outW, outH)

      if (options.chromaKey) {
        const imgData = ctx.getImageData(0, 0, outW, outH)
        const matted = chromaKeyMatte(imgData, options.chromaKey)
        ctx.putImageData(matted, 0, 0)
      }

      frames.push({
        id: nextFrameId(),
        canvas,
        previewUrl: canvas.toDataURL('image/png'),
        width: outW,
        height: outH,
        delayMs,
        enabled: true,
        label: `V#${i + 1} (${t.toFixed(2)}s)`,
      })
      options.onProgress?.(i + 1, count)
    }

    return frames
  } finally {
    video.src = ''
    URL.revokeObjectURL(url)
  }
}

export async function loadImagesAsFrames(files: File[], fps = 12): Promise<SpriteFrame[]> {
  const sorted = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  )
  const delayMs = Math.round(1000 / Math.max(1, fps))
  const frames: SpriteFrame[] = []

  for (const file of sorted) {
    const { image, url } = await loadImageElement(file)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(image, 0, 0)
      frames.push({
        id: nextFrameId(),
        canvas,
        previewUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
        delayMs,
        enabled: true,
        label: file.name.replace(/\.[^.]+$/, ''),
      })
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return frames
}

export interface ComposeSheetOptions {
  columns: number
  padding: number
  fps: number
  sheetName?: string
}

export function composeSpritesheet(
  frames: SpriteFrame[],
  options: ComposeSheetOptions,
): { canvas: HTMLCanvasElement; atlasJson: string; rows: number; cellWidth: number; cellHeight: number } {
  const active = frames.filter((f) => f.enabled)
  if (!active.length) {
    throw new Error('没有启用的帧可供合成。')
  }

  const cellWidth = Math.max(...active.map((f) => f.width))
  const cellHeight = Math.max(...active.map((f) => f.height))
  const cols = Math.max(1, Math.min(options.columns, active.length))
  const rows = Math.ceil(active.length / cols)
  const pad = Math.max(0, options.padding)

  const canvas = document.createElement('canvas')
  canvas.width = cols * cellWidth + Math.max(0, cols - 1) * pad
  canvas.height = rows * cellHeight + Math.max(0, rows - 1) * pad
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false

  const frameEntries: Record<
    string,
    {
      frame: { x: number; y: number; w: number; h: number }
      duration: number
    }
  > = {}

  active.forEach((frame, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = col * (cellWidth + pad)
    const y = row * (cellHeight + pad)
    const offsetX = Math.floor((cellWidth - frame.width) / 2)
    const offsetY = Math.floor((cellHeight - frame.height) / 2)
    ctx.drawImage(frame.canvas, x + offsetX, y + offsetY)

    const key = `frame_${String(index + 1).padStart(3, '0')}`
    frameEntries[key] = {
      frame: { x, y, w: cellWidth, h: cellHeight },
      duration: Math.round(1000 / Math.max(1, options.fps)),
    }
  })

  const atlas = {
    meta: {
      app: 'DoGame Toolkit',
      image: options.sheetName ?? 'spritesheet.png',
      size: { w: canvas.width, h: canvas.height },
      grid: { columns: cols, rows, cellWidth, cellHeight, padding: pad },
      fps: options.fps,
      frameCount: active.length,
    },
    frames: frameEntries,
  }

  return {
    canvas,
    atlasJson: JSON.stringify(atlas, null, 2),
    rows,
    cellWidth,
    cellHeight,
  }
}

export async function encodeFramesToGif(
  frames: SpriteFrame[],
  options: { fps: number; transparent: boolean; quality?: number },
): Promise<Blob> {
  const active = frames.filter((f) => f.enabled)
  if (!active.length) {
    throw new Error('没有启用的帧可供导出 GIF。')
  }

  const width = Math.max(...active.map((f) => f.width))
  const height = Math.max(...active.map((f) => f.height))
  const delayMs = Math.max(20, Math.round(1000 / Math.max(1, options.fps)))

  const scratch = document.createElement('canvas')
  scratch.width = width
  scratch.height = height
  const sCtx = scratch.getContext('2d', { willReadFrequently: true })!

  if (options.transparent) {
    const gifFrames = active.map((frame) => {
      sCtx.clearRect(0, 0, width, height)
      const ox = Math.floor((width - frame.width) / 2)
      const oy = Math.floor((height - frame.height) / 2)
      sCtx.drawImage(frame.canvas, ox, oy)
      return {
        imageData: sCtx.getImageData(0, 0, width, height),
        delayMs: frame.delayMs || delayMs,
      }
    })
    return encodeTransparentGif(gifFrames, {
      width,
      height,
      transparent: true,
      alphaThreshold: 64,
    })
  }

  const workerBlob = new Blob([gifWorkerCode], { type: 'application/javascript' })
  const workerUrl = URL.createObjectURL(workerBlob)

  try {
    return await new Promise<Blob>((resolve, reject) => {
      const gif = new GIF({
        workers: 2,
        quality: options.quality ?? 10,
        width,
        height,
        workerScript: workerUrl,
        transparent: null,
      })

      for (const frame of active) {
        sCtx.clearRect(0, 0, width, height)
        const ox = Math.floor((width - frame.width) / 2)
        const oy = Math.floor((height - frame.height) / 2)
        sCtx.drawImage(frame.canvas, ox, oy)
        gif.addFrame(scratch, { copy: true, delay: delayMs })
      }

      gif.on('finished', (blob) => resolve(blob))
      gif.on('abort', () => reject(new Error('GIF 编码被中断。')))
      gif.render()
    })
  } finally {
    URL.revokeObjectURL(workerUrl)
  }
}

export async function exportFramesToZip(frames: SpriteFrame[], prefix = 'frame'): Promise<Blob> {
  const active = frames.filter((f) => f.enabled)
  if (!active.length) {
    throw new Error('没有启用的帧可供打包。')
  }
  const zip = new JSZip()
  const digits = Math.max(3, String(active.length).length)
  for (let i = 0; i < active.length; i++) {
    const blob = await canvasToPngBlob(active[i].canvas)
    zip.file(`${prefix}_${String(i + 1).padStart(digits, '0')}.png`, blob)
  }
  return zip.generateAsync({ type: 'blob' })
}
