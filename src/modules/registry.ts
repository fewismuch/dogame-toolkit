import { Compass, Image, Shapes } from 'lucide-react'
import type { ExternalTool, ToolPlugin } from '../core/toolRegistry.ts'
import { dungeonTool } from './dungeon/index.ts'
import { normalTool } from './normal/index.ts'
import { paletteTool } from './palette/index.ts'
import { pixelTool } from './pixel/index.ts'
import { sfxTool } from './sfx/index.ts'
import { spritesheetTool } from './spritesheet/index.ts'
import { vfxTool } from './vfx/index.ts'

/**
 * Central tool plugin registry.
 * To add a new tool: create src/modules/<toolId>/ exporting a ToolPlugin and append it here.
 */
export const REGISTERED_TOOLS: ToolPlugin[] = [
  pixelTool,
  paletteTool,
  spritesheetTool,
  vfxTool,
  normalTool,
  sfxTool,
  dungeonTool,
]

/**
 * Curated external web tools linked directly from the Home dashboard.
 */
export const EXTERNAL_TOOLS: ExternalTool[] = [
  {
    id: 'photocraft',
    name: 'PhotoCraft 在线修图',
    enName: 'PhotoCraft Editor',
    url: 'https://photo-craft.online/editor',
    summary: '基于 Rust + WebAssembly 的免费开源浏览器修图与 PSD 分层编辑器，支持图层、蒙版、画笔与调色层。',
    enSummary:
      'Free open-source Rust/WASM browser photo & layered PSD editor with masks, brushes, and adjustment layers.',
    tags: ['图层与蒙版', 'PSD 读写', '免登录'],
    enTags: ['Layers & Masks', 'PSD Support', 'No Account'],
    icon: Image,
  },
  {
    id: 'game-icons',
    name: 'Game-icons 游戏图标库',
    enName: 'Game-icons.net',
    url: 'https://game-icons.net/',
    summary: '收录 4,180+ 免费游戏 SVG / PNG 图标，涵盖技能、武器、道具、状态与建筑，支持在线改色与自定义背景导出。',
    enSummary:
      '4,180+ free game SVG & PNG icons for skills, weapons, items, and buffs with live color & backdrop customization.',
    tags: ['4180+ 图标', 'SVG / PNG', '在线改色'],
    enTags: ['4,180+ Icons', 'SVG / PNG', 'Live Recolor'],
    icon: Shapes,
  },
  {
    id: 'watabou-dungeon',
    name: 'Watabou 奇幻地图合集',
    enName: 'Watabou Procgen Arcana',
    url: 'https://watabou.github.io/index.html',
    summary: '经典的程序化跑团地图合集（疆域 / 城镇 / 村庄 / 洞穴 / 地牢 / 宅邸），支持导出 PNG / SVG / JSON。',
    enSummary:
      'Classic procedural tabletop map suite (Realm, City, Village, Cave, Dungeon, Dwelling) exporting PNG/SVG/JSON.',
    tags: ['6 种地图合集', 'PNG / SVG / JSON', '免费商用'],
    enTags: ['6-Map Suite', 'PNG / SVG / JSON', 'Commercial OK'],
    icon: Compass,
  },
]

export function findToolById(id: string | null): ToolPlugin | undefined {
  if (!id) return undefined
  return REGISTERED_TOOLS.find((tool) => tool.id === id)
}
