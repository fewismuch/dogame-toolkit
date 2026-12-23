/**
 * Shared low-level image & file helpers used across independent tool modules.
 */

export type RgbTuple = [number, number, number]

export interface RawImageBuffer {
  width: number
  height: number
  data: Uint8ClampedArray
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

export function readFileToBuffer(file: File): Promise<RawImageBuffer> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve({ width: data.width, height: data.height, data: data.data })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`无法解码图像：${file.name}`))
    }
    img.src = url
  })
}
