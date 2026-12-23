import { lazy } from 'react'
import { Map } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const dungeonTool: ToolPlugin = {
  id: 'dungeon',
  name: '奇幻地图工坊',
  enName: 'Fantasy Map Studio',
  category: '地图与关卡',
  summary: '六合一程序化地图生成器：涵盖地牢、洞穴、宅邸、村庄、城镇与疆域，支持手绘排线与像素风格、触控板缩放平移及 PNG/SVG/JSON 导出。',
  enSummary:
    '6-in-1 procedural map suite covering Dungeon, Cave, Dwelling, Village, City, and Realm with hand-drawn/pixel themes, trackpad pan/zoom, and PNG/SVG/JSON export.',
  features: ['地牢 / 洞穴 / 宅邸 / 村庄 / 城镇 / 疆域', '羊皮纸 / 墨水 / 蓝图 / 像素主题', '画布内触控板缩放与拖拽平移', '导出 PNG / SVG / 关卡 JSON'],
  enFeatures: [
    'Dungeon / Cave / Dwelling / Village / City / Realm',
    'Parchment / Ink / Blueprint / Pixel Themes',
    'Trackpad Pan & Pinch-Zoom Viewport',
    'Export PNG / SVG / Level JSON',
  ],
  icon: Map,
  component: lazy(() =>
    import('./DungeonModule.tsx').then((m) => ({ default: m.DungeonModule })),
  ),
}
