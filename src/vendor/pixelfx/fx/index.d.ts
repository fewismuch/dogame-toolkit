import type { PixelFxModule } from '../core/index.js'

export interface PixelFxCategoryRaw {
  id: string
  name: string
  blurb: string
}

export const effects: Record<string, PixelFxModule>
export const categories: PixelFxCategoryRaw[]
