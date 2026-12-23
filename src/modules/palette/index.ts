import { lazy } from 'react'
import { Palette } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const paletteTool: ToolPlugin = {
  id: 'palette',
  name: '色板与去背',
  enName: 'Palette & Matte',
  category: '抠图与色彩',
  summary: '单图色键/泛洪抠图（溢色抑制 + 边缘收缩）、双背景差值抠图，以及调色板量化与多格式导出。',
  enSummary:
    'Single-image chroma/flood matting with despill & edge shrink, dual-backdrop difference matting, and palette quantization.',
  features: ['边缘泛洪 / 全局色键去背', '绿/蓝幕溢色抑制与去毛边', '黑白双背景差值抠图', '导出 .GPL / .JSON / PNG 色卡'],
  enFeatures: [
    'Flood / Global Chroma Key',
    'Green/Blue Despill & Edge Shrink',
    'Dual-Backdrop Difference Matte',
    'Export .GPL / .JSON / PNG Swatch',
  ],
  icon: Palette,
  component: lazy(() =>
    import('./PaletteMatteModule.tsx').then((m) => ({ default: m.PaletteMatteModule })),
  ),
}
