/**
 * Browser adaptation of perfectPixel's fixed-grid path:
 * Sobel edge projections, local grid-line refinement, then center / median / majority sampling per cell.
 * Migrated & typed from godot-scene-weaver/js/image-processing.js
 * (references https://github.com/theamusing/perfectPixel and perfectPixel_webdemo, MIT).
 */

import { reduceColors } from './reduceColors.ts'
import type { RawImageBuffer } from './reduceColors.ts'

export type RgbTuple = [number, number, number]
export type SampleMethod = 'center' | 'median' | 'majority'

export interface GridBand {
  start: number
  end: number
}

export interface GridBands {
  x: GridBand[]
  y: GridBand[]
}

export interface GridSpacing {
  left: number
  right: number
  top: number
  bottom: number
  columnGap: number
  rowGap: number
}

export interface GridDetectionOptions {
  backgroundColor?: RgbTuple
  tolerance?: number
}

export interface ColorAdjustOptions {
  saturation: number
  contrast: number
}

export class GridCountMismatchError extends Error {
  readonly code = 'GRID_COUNT_MISMATCH'
  readonly detectedColumns: number
  readonly detectedRows: number

  constructor(detectedColumns: number, detectedRows: number, expectedColumns: number, expectedRows: number) {
    super(
      `自动识别到 ${detectedColumns} 列、${detectedRows} 行内容，与设定的 ${expectedColumns} 列、${expectedRows} 行不符。`,
    )
    this.name = 'GridCountMismatchError'
    this.detectedColumns = detectedColumns
    this.detectedRows = detectedRows
  }
}

export const EQUAL_SPACING: GridSpacing = {
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
  columnGap: 0,
  rowGap: 0,
}

export function rgbToHex(rgb: ArrayLike<number>): string {
  return `#${[rgb[0], rgb[1], rgb[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function hexToRgb(value: string): RgbTuple {
  return [
    Number.parseInt(value.slice(1, 3), 16) || 0,
    Number.parseInt(value.slice(3, 5), 16) || 0,
    Number.parseInt(value.slice(5, 7), 16) || 0,
  ]
}

export function removeSolidBackground(
  image: RawImageBuffer,
  color: RgbTuple,
  tolerance = 12,
): RawImageBuffer {
  const { width, height } = image
  const data = new Uint8ClampedArray(image.data)
  const visited = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  let head = 0
  let tail = 0

  const matches = (i: number) => {
    const p = i * 4
    return (
      data[p + 3] === 0 ||
      (Math.abs(data[p] - color[0]) <= tolerance &&
        Math.abs(data[p + 1] - color[1]) <= tolerance &&
        Math.abs(data[p + 2] - color[2]) <= tolerance)
    )
  }

  const add = (i: number) => {
    if (!visited[i] && matches(i)) {
      visited[i] = 1
      queue[tail++] = i
    }
  }

  for (let x = 0; x < width; x++) {
    add(x)
    add((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    add(y * width)
    add(y * width + width - 1)
  }

  while (head < tail) {
    const i = queue[head++]
    const x = i % width
    const y = (i / width) | 0
    data[i * 4 + 3] = 0
    if (x > 0) add(i - 1)
    if (x + 1 < width) add(i + 1)
    if (y > 0) add(i - width)
    if (y + 1 < height) add(i + width)
  }

  return { width, height, data }
}

export function refinedGrid(
  image: RawImageBuffer,
  gridWidth: number,
  gridHeight: number,
  intensity = 0.25,
): { x: Int32Array; y: Int32Array } {
  const { width, height, data } = image
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4
    const a = data[p + 3] / 255
    gray[i] = a * (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) + (1 - a) * 255
  }

  const gx = new Float32Array(width)
  const gy = new Float32Array(height)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const sx =
        -gray[i - width - 1] +
        gray[i - width + 1] -
        2 * gray[i - 1] +
        2 * gray[i + 1] -
        gray[i + width - 1] +
        gray[i + width + 1]
      const sy =
        -gray[i - width - 1] -
        2 * gray[i - width] -
        gray[i - width + 1] +
        gray[i + width - 1] +
        2 * gray[i + width] +
        gray[i + width + 1]
      gx[x] += Math.abs(sx)
      gy[y] += Math.abs(sy)
    }
  }

  const axis = (length: number, cells: number, projection: Float32Array): Int32Array => {
    const coords = new Int32Array(cells + 1)
    coords[cells] = length
    const cell = length / cells
    const radius = cell * intensity
    for (let n = 1; n < cells; n++) {
      const expected = Math.round(n * cell)
      let best = expected
      let strength = 0
      const lo = Math.max(coords[n - 1] + 1, Math.ceil(n * cell - radius), 1)
      const hi = Math.min(Math.floor(n * cell + radius), length - (cells - n), length - 2)
      for (let p = lo; p <= hi; p++) {
        if (
          projection[p] > projection[p - 1] &&
          projection[p] >= projection[p + 1] &&
          projection[p] > strength
        ) {
          best = p
          strength = projection[p]
        }
      }
      coords[n] = Math.max(coords[n - 1] + 1, Math.min(best, length - (cells - n)))
    }
    return coords
  }

  return { x: axis(width, gridWidth, gx), y: axis(height, gridHeight, gy) }
}

function median(values: number[]): number {
  values.sort((a, b) => a - b)
  const middle = Math.floor(values.length / 2)
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2
}

function sampleMedianCell(
  image: RawImageBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  result: Uint8ClampedArray,
  target: number,
) {
  const alpha: number[] = []
  const channels: [number[], number[], number[]] = [[], [], []]
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * image.width + x) * 4
      const a = image.data[p + 3]
      alpha.push(a)
      if (a >= 128) {
        channels[0].push(image.data[p])
        channels[1].push(image.data[p + 1])
        channels[2].push(image.data[p + 2])
      }
    }
  }
  if (!alpha.length || median(alpha) < 128 || !channels[0].length) return
  result[target] = median(channels[0])
  result[target + 1] = median(channels[1])
  result[target + 2] = median(channels[2])
  result[target + 3] = 255
}

function sampleMajorityCell(
  image: RawImageBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  result: Uint8ClampedArray,
  target: number,
) {
  const width = x1 - x0
  const area = width * (y1 - y0)
  if (area <= 0) return
  const count = Math.min(128, area)
  const samples = new Uint8Array(count * 4)
  for (let sample = 0; sample < count; sample++) {
    const position = Math.floor(((sample + 0.5) * area) / count)
    const x = x0 + (position % width)
    const y = y0 + Math.floor(position / width)
    const source = (y * image.width + x) * 4
    for (let ch = 0; ch < 4; ch++) samples[sample * 4 + ch] = image.data[source + ch]
  }

  const centers: [number[], number[]] = [
    Array.from(samples.slice(0, 4)),
    Array.from(samples.slice(0, 4)),
  ]
  let farthest = -1
  for (let sample = 0; sample < count; sample++) {
    let distance = 0
    for (let ch = 0; ch < 4; ch++) {
      const delta = samples[sample * 4 + ch] - centers[0][ch]
      distance += delta * delta
    }
    if (distance > farthest) {
      farthest = distance
      for (let ch = 0; ch < 4; ch++) centers[1][ch] = samples[sample * 4 + ch]
    }
  }

  let sizes: [number, number] = [0, 0]
  for (let iter = 0; iter < 6; iter++) {
    const sums = [new Float64Array(4), new Float64Array(4)]
    sizes = [0, 0]
    for (let sample = 0; sample < count; sample++) {
      let first = 0
      let second = 0
      for (let ch = 0; ch < 4; ch++) {
        const value = samples[sample * 4 + ch]
        first += (value - centers[0][ch]) ** 2
        second += (value - centers[1][ch]) ** 2
      }
      const cluster = second < first ? 1 : 0
      sizes[cluster]++
      for (let ch = 0; ch < 4; ch++) sums[cluster][ch] += samples[sample * 4 + ch]
    }
    for (let cluster = 0; cluster < 2; cluster++) {
      if (sizes[cluster]) {
        for (let ch = 0; ch < 4; ch++) {
          centers[cluster][ch] = sums[cluster][ch] / sizes[cluster]
        }
      }
    }
  }

  const winner = centers[sizes[1] >= sizes[0] ? 1 : 0]
  for (let ch = 0; ch < 4; ch++) result[target + ch] = winner[ch]
}

export function sampleRefinedGrid(
  image: RawImageBuffer,
  gridWidth: number,
  gridHeight: number,
  method: SampleMethod = 'center',
): RawImageBuffer {
  const { x, y } = refinedGrid(image, gridWidth, gridHeight)
  const result = new Uint8ClampedArray(gridWidth * gridHeight * 4)
  for (let row = 0; row < gridHeight; row++) {
    for (let col = 0; col < gridWidth; col++) {
      const target = (row * gridWidth + col) * 4
      if (method === 'median') {
        sampleMedianCell(image, x[col], y[row], x[col + 1], y[row + 1], result, target)
      } else if (method === 'majority') {
        sampleMajorityCell(image, x[col], y[row], x[col + 1], y[row + 1], result, target)
      } else {
        const sx = Math.min(image.width - 1, Math.floor((x[col] + x[col + 1]) / 2))
        const sy = Math.min(image.height - 1, Math.floor((y[row] + y[row + 1]) / 2))
        const source = (sy * image.width + sx) * 4
        for (let ch = 0; ch < 4; ch++) result[target + ch] = image.data[source + ch]
      }
      if (result[target + 3] < 128) result.fill(0, target, target + 4)
      else result[target + 3] = 255
    }
  }
  return { width: gridWidth, height: gridHeight, data: result }
}

function adjustPixelColors(data: Uint8ClampedArray, saturation: number, contrast: number) {
  const sat = saturation / 100
  const con = contrast / 100
  if (sat === 1 && con === 1) return
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    const red = (data[i] - 128) * con + 128
    const green = (data[i + 1] - 128) * con + 128
    const blue = (data[i + 2] - 128) * con + 128
    const gray = 0.2126 * red + 0.7152 * green + 0.0722 * blue
    data[i] = gray + (red - gray) * sat
    data[i + 1] = gray + (green - gray) * sat
    data[i + 2] = gray + (blue - gray) * sat
  }
}

function hasVisibleContent(
  image: RawImageBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] >= 128) return true
    }
  }
  return false
}

function inkRuns(
  image: RawImageBuffer,
  axis: 'x' | 'y',
  detection: GridDetectionOptions,
): GridBand[] {
  const length = axis === 'x' ? image.width : image.height
  const other = axis === 'x' ? image.height : image.width
  const { backgroundColor, tolerance = 0 } = detection
  const runs: GridBand[] = []
  let start = -1

  for (let n = 0; n < length; n++) {
    let hasInk = false
    for (let m = 0; m < other; m++) {
      const x = axis === 'x' ? n : m
      const y = axis === 'x' ? m : n
      const p = (y * image.width + x) * 4
      if (image.data[p + 3] < 128) continue
      if (
        backgroundColor &&
        Math.abs(image.data[p] - backgroundColor[0]) <= tolerance &&
        Math.abs(image.data[p + 1] - backgroundColor[1]) <= tolerance &&
        Math.abs(image.data[p + 2] - backgroundColor[2]) <= tolerance
      ) {
        continue
      }
      hasInk = true
      break
    }
    if (hasInk && start < 0) start = n
    if (!hasInk && start >= 0) {
      runs.push({ start, end: n })
      start = -1
    }
  }
  if (start >= 0) runs.push({ start, end: length })
  return runs
}

function regularBands(
  length: number,
  count: number,
  leading: number,
  trailing: number,
  gap: number,
): GridBand[] {
  const cell = (length - leading - trailing - gap * (count - 1)) / count
  if (cell < 1) throw new Error('边缘与间隔之和过大，格子宽度不足 1 像素。')
  return Array.from({ length: count }, (_, i) => ({
    start: Math.round(leading + i * (cell + gap)),
    end: Math.round(leading + i * (cell + gap) + cell),
  }))
}

export function detectGridBands(
  image: Pick<RawImageBuffer, 'width' | 'height'> & Partial<Pick<RawImageBuffer, 'data'>>,
  columns: number,
  rows: number,
  spacing: GridSpacing | null = null,
  detection: GridDetectionOptions = {},
): GridBands {
  if (spacing) {
    return {
      x: regularBands(image.width, columns, spacing.left, spacing.right, spacing.columnGap),
      y: regularBands(image.height, rows, spacing.top, spacing.bottom, spacing.rowGap),
    }
  }
  if (!image.data) {
    throw new Error('自动网格识别需要完整的图像像素数据。')
  }
  const fullImage = image as RawImageBuffer
  const x = inkRuns(fullImage, 'x', detection)
  const y = inkRuns(fullImage, 'y', detection)
  if (columns === 1 && x.length) x.splice(0, x.length, { start: x[0].start, end: x[x.length - 1].end })
  if (rows === 1 && y.length) y.splice(0, y.length, { start: y[0].start, end: y[y.length - 1].end })
  if (x.length !== columns || y.length !== rows) {
    throw new GridCountMismatchError(x.length, y.length, columns, rows)
  }
  return { x, y }
}

export function extractSpacingFromBands(
  bands: GridBands,
  width: number,
  height: number,
): GridSpacing {
  const avgGap = (runs: GridBand[]) =>
    runs.length < 2
      ? 0
      : Math.round(
          runs.slice(1).reduce((sum, band, idx) => sum + band.start - runs[idx].end, 0) /
            (runs.length - 1),
        )
  return {
    left: bands.x[0].start,
    right: Math.max(0, width - bands.x[bands.x.length - 1].end),
    top: bands.y[0].start,
    bottom: Math.max(0, height - bands.y[bands.y.length - 1].end),
    columnGap: Math.max(0, avgGap(bands.x)),
    rowGap: Math.max(0, avgGap(bands.y)),
  }
}

export function pixelateGridImage(
  image: RawImageBuffer,
  columns: number,
  rows: number,
  tileWidth: number,
  tileHeight: number,
  spacing: GridSpacing | null = null,
  scale = 4,
  detection: GridDetectionOptions = {},
  color: ColorAdjustOptions = { saturation: 100, contrast: 100 },
  sampleMethod: SampleMethod = 'center',
  preReduceColors = 0,
): { canvas: HTMLCanvasElement; count: number; bands: GridBands } {
  const bands = detectGridBands(image, columns, rows, spacing, detection)
  const source = document.createElement('canvas')
  source.width = image.width
  source.height = image.height
  source
    .getContext('2d')!
    .putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0)

  const large = document.createElement('canvas')
  large.width = tileWidth * scale
  large.height = tileHeight * scale
  const largeCtx = large.getContext('2d', { willReadFrequently: true })!

  const result = document.createElement('canvas')
  result.width = columns * tileWidth
  result.height = rows * tileHeight
  const output = result.getContext('2d')!

  let count = 0
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const xBand = bands.x[col]
      const yBand = bands.y[row]
      if (!hasVisibleContent(image, xBand.start, yBand.start, xBand.end, yBand.end)) continue
      const cropWidth = xBand.end - xBand.start
      const cropHeight = yBand.end - yBand.start

      let tileSource = source
      let sourceX = xBand.start
      let sourceY = yBand.start

      if (preReduceColors > 0) {
        const cropData = new Uint8ClampedArray(cropWidth * cropHeight * 4)
        for (let y = 0; y < cropHeight; y++) {
          const offset = ((yBand.start + y) * image.width + xBand.start) * 4
          cropData.set(image.data.subarray(offset, offset + cropWidth * 4), y * cropWidth * 4)
        }
        const reduced = reduceColors(
          { width: cropWidth, height: cropHeight, data: cropData },
          preReduceColors,
        )
        tileSource = document.createElement('canvas')
        tileSource.width = cropWidth
        tileSource.height = cropHeight
        tileSource.getContext('2d')!.putImageData(reduced.imageData, 0, 0)
        sourceX = 0
        sourceY = 0
      }

      largeCtx.clearRect(0, 0, large.width, large.height)
      largeCtx.imageSmoothingEnabled = !preReduceColors
      largeCtx.imageSmoothingQuality = 'high'
      largeCtx.drawImage(tileSource, sourceX, sourceY, cropWidth, cropHeight, 0, 0, large.width, large.height)

      const pixels = sampleRefinedGrid(
        largeCtx.getImageData(0, 0, large.width, large.height),
        tileWidth,
        tileHeight,
        sampleMethod,
      )
      adjustPixelColors(pixels.data, color.saturation, color.contrast)
      output.putImageData(
        new ImageData(new Uint8ClampedArray(pixels.data), tileWidth, tileHeight),
        col * tileWidth,
        row * tileHeight,
      )
      count++
    }
  }

  return { canvas: result, count, bands }
}
