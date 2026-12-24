import { lazy } from 'react'
import { Sparkles } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const vfxTool: ToolPlugin = {
  id: 'vfx',
  name: '2D 技能特效工坊',
  enName: '2D Skill VFX Studio',
  category: '技能特效',
  summary:
    '内置 260 款程序化像素技能特效与 50 组调优预设，支持横版卷轴/俯视角切换、色板与粒子微调、自定义角色预览及精灵表/Godot 分层/GIF 导出。',
  enSummary:
    '260 procedural pixel-art skill VFX with 50 tuned presets, side-view/top-down switching, palette & particle tuning, custom actor preview, and Sprite Sheet / Godot Layers / GIF export.',
  features: [
    '260 款程序化像素技能特效（21 大类）',
    '横版卷轴 / 俯视角配置与 50 组精选预设',
    '色板替换、每特效参数与粒子组微调',
    '导出精灵表 PNG+JSON / Godot 前后分层 ZIP / GIF',
  ],
  enFeatures: [
    '260 Procedural Pixel VFX (21 Categories)',
    'Side-View / Top-Down Modes & 50 Presets',
    'Palette Swap, Per-FX Options & Particle Tuning',
    'Export Sprite Sheet, Godot Back/Front ZIP & GIF',
  ],
  icon: Sparkles,
  component: lazy(() =>
    import('./VfxModule.tsx').then((m) => ({ default: m.VfxModule })),
  ),
}
