import { lazy } from 'react'
import { Film } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const spritesheetTool: ToolPlugin = {
  id: 'spritesheet',
  name: '精灵表与动画',
  enName: 'Sprite & Anim',
  category: '动画与图集',
  summary: '统一帧序列工作台：支持精灵表切分、GIF 拆帧、视频抽帧与多图导入，支持洋葱皮预览与重排导出。',
  enSummary:
    'Unified frame-sequence workspace for spritesheet slicing, GIF splitting, video frame extraction, onion-skin preview, and repacking.',
  features: ['精灵表切分与导出行列解耦', 'GIF 拆帧与动态 GIF 编码', '纯前端视频抽帧 + 绿幕去背', '非破坏式时间轴与洋葱皮'],
  enFeatures: [
    'Decoupled Slice & Export Grid',
    'GIF Decode & Animated GIF Export',
    'Client-Side Video Extract + Keying',
    'Non-Destructive Timeline & Onion Skin',
  ],
  icon: Film,
  component: lazy(() =>
    import('./SpritesheetModule.tsx').then((m) => ({ default: m.SpritesheetModule })),
  ),
}
