export type ToolModuleId = 'pixel' | 'palette' | 'spritesheet' | 'normal'

export interface ToolModuleMeta {
  id: ToolModuleId
  label: string
  enLabel: string
  shortcut: string
  badge: string
  summary: string
  inspiredBy?: string
}

export const TOOL_MODULES: ToolModuleMeta[] = [
  {
    id: 'pixel',
    label: '完美像素',
    enLabel: 'PIXEL PERFECT',
    shortcut: '1',
    badge: 'Sobel + OKLab',
    summary: '逐格裁剪、Sobel 网格边缘校正、中心/中位数/多数色取样与每格 OKLab 减色导出。',
    inspiredBy: '迁移自 godot-scene-weaver 图片处理工具',
  },
  {
    id: 'palette',
    label: '色板与去背',
    enLabel: 'PALETTE & MATTE',
    shortcut: '2',
    badge: 'Chroma + 双背景',
    summary: '色键/泛洪抠图、绿幕溢色抑制、双背景差值 Alpha 提取与 OKLab 调色板量化导出。',
    inspiredBy: '融合 godot-scene-weaver OKLab 与 FrameRonin 抠图管线',
  },
  {
    id: 'spritesheet',
    label: '精灵表与动画',
    enLabel: 'SPRITE & ANIM',
    shortcut: '3',
    badge: 'Sheet / GIF / Video',
    summary: '精灵表切分、GIF 拆帧、视频抽帧、非破坏式帧时间轴与洋葱皮预览，一键重排导出图集/GIF/ZIP。',
    inspiredBy: '参考 FrameRonin 精灵表调整、GIF 互转与视频抽帧工作流',
  },
  {
    id: 'normal',
    label: '法线贴图',
    enLabel: 'NORMAL MAP',
    shortcut: '4',
    badge: '2D Light Preview',
    summary: '基于亮度与 Alpha 倒角生成 2D 精灵法线贴图，支持 OpenGL/DirectX 翻转与实时点光源打光预览。',
  },
]
