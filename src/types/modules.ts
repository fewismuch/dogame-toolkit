export type ToolModuleId = 'pixel' | 'palette' | 'spritesheet' | 'normal'

export interface ToolModuleMeta {
  id: ToolModuleId
  label: string
  enLabel: string
  summary: string
  migrationNote: string
  plannedCapabilities: string[]
  status: 'placeholder'
}

export const TOOL_MODULES: ToolModuleMeta[] = [
  {
    id: 'pixel',
    label: '完美像素',
    enLabel: 'pixel',
    summary: '像素网格对齐、去杂色、轮廓规整与 Godot 资产导出管线。',
    migrationNote:
      '预留位置：后续将迁入现有 godot-scene-weaver 中的完美像素处理与网格校验逻辑（建议挂在 src/modules/pixel/ 下，复用右侧拖拽上传与预览壳子）。',
    plannedCapabilities: [
      '迁入 godot-scene-weaver 像素网格检测与重采样逻辑',
      '非整数倍缩放检测与边缘杂像素清理',
      '像素化前后对比视图与一键导出 PNG',
    ],
    status: 'placeholder',
  },
  {
    id: 'palette',
    label: '色板与去背',
    enLabel: 'palette',
    summary: '提取并量化限定色板，支持色键 / 泛洪式去背与边缘净化。',
    migrationNote:
      '待接入色板量化与背景抠除算法（建议挂在 src/modules/palette/ 下）。',
    plannedCapabilities: [
      '色板提取、排序与索引色映射（支持抖动开关）',
      '容差可调的背景抠除与半透明边缘清理',
      '导出调色板 JSON / GPL / PNG 色卡',
    ],
    status: 'placeholder',
  },
  {
    id: 'spritesheet',
    label: '精灵表与动画',
    enLabel: 'spritesheet',
    summary: '精灵表切片、图集打包、GIF 拆帧与循环动画实时预览。',
    migrationNote:
      '待接入 gifuct-js / gif.js / jszip 依赖（已在 package.json 中预装，建议挂在 src/modules/spritesheet/ 下）。',
    plannedCapabilities: [
      '按行列或固定宽高切分精灵表并批量导出 ZIP',
      'GIF 解析拆帧与逐帧时长调节预览',
      '打包导出精灵表 PNG 与 Godot SpriteFrames 元数据',
    ],
    status: 'placeholder',
  },
  {
    id: 'normal',
    label: '法线贴图',
    enLabel: 'normal',
    summary: '基于高度 / 亮度信息生成 2D 精灵法线贴图，支持光源实时预览。',
    migrationNote:
      '待接入 Sobel / Prewitt 法线解算与 2D 点光源着色预览（建议挂在 src/modules/normal/ 下）。',
    plannedCapabilities: [
      '强度、平滑半径与高度通道映射调节',
      'OpenGL / DirectX（Y 轴翻转）坐标系切换',
      '2D 光源拖拽照射预览与法线 PNG 导出',
    ],
    status: 'placeholder',
  },
]
