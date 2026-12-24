export interface PixelFxFrame {
  w: number
  h: number
  c: Uint32Array
  l: Uint32Array
}

export interface PixelFxActor {
  custom?: boolean
  mask?: { w: number; h: number; data: Uint8Array }
  pixels?: Uint32Array
  x?: number
  y?: number
  w?: number
  h?: number
  k?: number
  head?: [number, number]
  chest?: [number, number]
  eyes?: [[number, number], [number, number]]
}

export interface PixelFxMeta {
  name: string
  desc: string
  size: [number, number]
  origin: [number, number]
  fps?: number
  duration?: number
  loop?: boolean
  bg?: string
  tags?: string[]
  actor?: number | boolean
  center?: boolean
  options?: Record<string, unknown>
  optionHelp?: Record<string, string>
}

export interface PixelFxActSpec {
  poses: Array<[number, ...unknown[]]>
  hits?: Array<{ t: number; stop?: number }>
  target?: unknown
  targets?: unknown
}

export interface PixelFxModule {
  meta: PixelFxMeta
  act?: PixelFxActSpec
  init?: (...args: unknown[]) => unknown
  update?: (...args: unknown[]) => unknown
  draw?: (...args: unknown[]) => unknown
  [key: string]: unknown
}

export interface PixelFxInstance {
  t: number
  options: Record<string, unknown> & { actor?: PixelFxActor }
  shake?: [number, number]
  update: (dt: number) => void
  draw: (frame: PixelFxFrame, layer?: string | { body?: boolean; target?: boolean }) => void
  done?: () => boolean
}

export const PAL: Record<string, string[]>
export const BACKDROPS: string[]
export const PART_GROUPS: Record<string, string>

export function rgb(r: number, g: number, b: number): number
export function createFrame(w: number, h: number): PixelFxFrame
export function clearFrame(frame: PixelFxFrame): PixelFxFrame
export function createFx(mod: PixelFxModule, opts?: Record<string, unknown>): PixelFxInstance
export function createAct(mod: PixelFxModule, opts?: Record<string, unknown>): PixelFxInstance
export function actBounds(mod: PixelFxModule): { x0: number; y0: number; x1: number; y1: number }
export function composite(
  frame: PixelFxFrame,
  out: Uint8ClampedArray,
  bgBuf: Uint32Array | null,
): void
export function backdrop(
  kind: string,
  w: number,
  h: number,
  y: number,
  x: number,
): Uint32Array
export function painterFor(frame: PixelFxFrame): {
  place: (x: number, y: number, flip: boolean) => unknown
}
export function drawActor(painter: unknown, actor: PixelFxActor, alpha: number): void
export function stockActor(kind?: number): PixelFxActor
export function actorAlphaOf(
  mod: PixelFxModule,
  t: number,
  opts?: Record<string, unknown>,
): number
export function effectDuration(
  meta: PixelFxMeta,
  mod: PixelFxModule,
  opts?: Record<string, unknown>,
): number
export function frameTimes(
  meta: PixelFxMeta,
  duration: number,
  fps: number,
): { n: number; at: (index: number) => number }
export function stepFx(inst: PixelFxInstance, dt: number, simFps: number): void
export function partGroups(mod: PixelFxModule): string[]
