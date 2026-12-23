import { lazy } from 'react'
import { Grid2X2 } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const pixelTool: ToolPlugin = {
  id: 'pixel',
  name: '完美像素',
  enName: 'Pixel Perfect',
  category: '像素处理',
  summary: '逐格自动/手动网格裁剪、边缘对齐重采样与每格减色，一键导出像素图集与分格小图。',
  enSummary:
    'Auto or manual cell cropping, edge-aligned grid resampling, and per-cell color quantization with PNG sheet & ZIP export.',
  features: ['自动网格间隔识别', '边缘对齐重采样', '中心/中位数/多数色取样', '每格减色 + ZIP 导出'],
  enFeatures: [
    'Auto Grid Pitch Detection',
    'Edge-Aligned Resampling',
    'Center / Median / Majority Sample',
    'Per-Cell Quantization + ZIP',
  ],
  icon: Grid2X2,
  component: lazy(() =>
    import('./PixelModule.tsx').then((m) => ({ default: m.PixelModule })),
  ),
}
