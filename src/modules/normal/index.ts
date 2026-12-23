import { lazy } from 'react'
import { Sparkles } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const normalTool: ToolPlugin = {
  id: 'normal',
  name: '法线贴图',
  enName: 'Normal Map',
  category: '光影与材质',
  summary: '基于亮度与 Alpha 倒角生成 2D 精灵切线空间法线贴图，内置交互式 2D 点光源实时打光预览。',
  enSummary:
    'Generate tangent-space 2D sprite normal maps from luminance and alpha bevels with interactive 2D point-light preview.',
  features: ['亮度 / Alpha 倒角 / 混合高度场', 'OpenGL (+Y) / DirectX (-Y) 切换', '鼠标拖动点光源实时打光', '适配 Godot CanvasTexture'],
  enFeatures: [
    'Luminance / Alpha Bevel / Hybrid Height',
    'OpenGL (+Y) / DirectX (-Y) Toggle',
    'Interactive 2D Point-Light Preview',
    'Ready for Godot CanvasTexture',
  ],
  icon: Sparkles,
  component: lazy(() =>
    import('./NormalMapModule.tsx').then((m) => ({ default: m.NormalMapModule })),
  ),
}
