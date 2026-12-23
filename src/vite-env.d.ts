/// <reference types="vite/client" />

declare module 'gif.js' {
  export interface GIFOptions {
    workers?: number
    quality?: number
    width?: number
    height?: number
    workerScript?: string
    background?: string
    transparent?: string | number | null
    repeat?: number
    dither?: boolean | string
  }

  export interface GIFFrameOptions {
    delay?: number
    copy?: boolean
    dispose?: number
  }

  export default class GIF {
    constructor(options?: GIFOptions)
    addFrame(
      image: CanvasImageSource | CanvasRenderingContext2D | ImageData,
      options?: GIFFrameOptions,
    ): void
    on(event: 'finished', listener: (blob: Blob, data: Uint8Array) => void): void
    on(event: 'progress', listener: (progress: number) => void): void
    on(event: 'abort' | 'start', listener: () => void): void
    render(): void
    abort(): void
  }
}

declare module 'gif.js/dist/gif.worker.js?raw' {
  const src: string
  export default src
}
