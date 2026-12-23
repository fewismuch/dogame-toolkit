/**
 * Verified Watabou Procgen Arcana live generator URLs and URL query-parameter builders.
 * All 6 generators run client-side on watabou.github.io and support direct iframe embedding,
 * URL parameterization (seed, tags, width/height, size), and built-in PNG/SVG/JSON/3D export.
 */

import type { FantasyMapKind } from './fantasyMaps.ts'

export interface WatabouTagOption {
  id: string
  zh: string
  en: string
}

export interface WatabouGeneratorSpec {
  id: FantasyMapKind
  baseUrl: string
  titleZh: string
  titleEn: string
  tipZh: string
  tipEn: string
  tags: WatabouTagOption[]
}

export const WATABOU_SPECS: Record<FantasyMapKind, WatabouGeneratorSpec> = {
  dungeon: {
    id: 'dungeon',
    baseUrl: 'https://watabou.github.io/one-page-dungeon/',
    titleZh: '单页地牢（原版）',
    titleEn: 'One Page Dungeon',
    tipZh: '画布内右键打开完整菜单，可导出 PNG / SVG / JSON / VOX（3D 体素），按 Enter 快速重抽。',
    tipEn: 'Right-click inside the map for full options and PNG / SVG / JSON / VOX export. Press Enter to reroll.',
    tags: [
      { id: 'small', zh: '小型', en: 'Small' },
      { id: 'medium', zh: '中型', en: 'Medium' },
      { id: 'large', zh: '大型', en: 'Large' },
      { id: 'multi-level', zh: '多层结构', en: 'Multi-level' },
      { id: 'compact', zh: '紧凑', en: 'Compact' },
      { id: 'dry', zh: '干燥无水', en: 'Dry' },
      { id: 'wet', zh: '含水域', en: 'Wet' },
      { id: 'winding', zh: '蜿蜒回廊', en: 'Winding' },
      { id: 'backdoor', zh: '双出口/后门', en: 'Backdoor' },
      { id: 'chaotic', zh: '不规则混乱', en: 'Chaotic' },
    ],
  },
  cave: {
    id: 'cave',
    baseUrl: 'https://watabou.github.io/cave-generator/',
    titleZh: '洞穴 / 林间空地（原版）',
    titleEn: 'Cave / Glade Generator',
    tipZh: '右键菜单可在洞穴（Cave）与林间空地（Glade）视图间切换，支持 PNG / SVG 导出。',
    tipEn: 'Right-click to switch between Cave and Glade views and export PNG / SVG.',
    tags: [
      { id: 'small', zh: '小型', en: 'Small' },
      { id: 'large', zh: '大型', en: 'Large' },
      { id: 'entrance', zh: '带洞口入口', en: 'Entrance' },
      { id: 'passage', zh: '双通道贯通', en: 'Passage' },
      { id: 'hub', zh: '中心大腔', en: 'Hub' },
      { id: 'burrows', zh: '密集地洞', en: 'Burrows' },
      { id: 'wet', zh: '地下水池', en: 'Wet' },
      { id: 'glade', zh: '林间空地', en: 'Glade' },
    ],
  },
  dwelling: {
    id: 'dwelling',
    baseUrl: 'https://watabou.github.io/dwellings/',
    titleZh: '宅邸 / 多层建筑（原版）',
    titleEn: 'Dwellings Generator',
    tipZh: '自带多层室内平面图 + 外部多视角立面图 + 蓝图编辑器；右键可切换视角或导出 PNG / SVG / JSON。',
    tipEn: 'Includes multi-storey floor plans, exterior elevations, and blueprint editor. Right-click to switch views or export PNG/SVG/JSON.',
    tags: [
      { id: 'small', zh: '小型住宅', en: 'Small' },
      { id: 'large', zh: '大型庄园', en: 'Large' },
      { id: 'tall', zh: '高层建筑', en: 'Tall' },
      { id: 'basement', zh: '带地下室', en: 'Basement' },
      { id: 'symmetric', zh: '对称结构', en: 'Symmetric' },
    ],
  },
  village: {
    id: 'village',
    baseUrl: 'https://watabou.github.io/village-generator/',
    titleZh: '乡村 / 村庄（原版）',
    titleEn: 'Village Generator',
    tipZh: '支持自定义宽高与地形 Tags；右键可单独重抽房屋/树木、切换纸面配色并导出 PNG / SVG / JSON。',
    tipEn: 'Supports custom width/height & terrain tags; right-click to reroll buildings, change style, or export PNG/SVG/JSON.',
    tags: [
      { id: 'river', zh: '河流', en: 'River' },
      { id: 'estuary', zh: '河口港湾', en: 'Estuary' },
      { id: 'island', zh: '岛屿村庄', en: 'Island' },
      { id: 'palisade', zh: '木栅栏围墙', en: 'Palisade' },
      { id: 'dense', zh: '密集房屋', en: 'Dense' },
      { id: 'sparse', zh: '稀疏分散', en: 'Sparse' },
      { id: 'grove', zh: '林中绿洲', en: 'Grove' },
      { id: 'isolated', zh: '孤立村落', en: 'Isolated' },
      { id: 'uncultivated', zh: '无农田荒野', en: 'Uncultivated' },
      { id: 'organic', zh: '自然曲线路网', en: 'Organic' },
    ],
  },
  city: {
    id: 'city',
    baseUrl: 'https://watabou.github.io/city-generator/',
    titleZh: '中世纪城镇（原版）',
    titleEn: 'Medieval Fantasy City',
    tipZh: '支持规模滑块与城堡/城墙/河流/海岸开关；右键菜单支持 Warp 微调、3D 城市浏览及 PNG / SVG / JSON 导出。',
    tipEn: 'Supports size slider & citadel/walls/river/coast toggles; right-click for Warp edit, 3D City Viewer, and PNG/SVG/JSON export.',
    tags: [],
  },
  realm: {
    id: 'realm',
    baseUrl: 'https://watabou.github.io/perilous-shores/',
    titleZh: '奇幻疆域 / 世界地图（原版）',
    titleEn: 'Perilous Shores (Realm)',
    tipZh: '点击地图上的城镇或地牢可直接联动打开城镇/地牢生成器；右键支持蓝图手绘陆地及 PNG / SVG 导出。',
    tipEn: 'Click any town or dungeon on the map to open it in City/Dungeon generators; right-click for blueprint editor & PNG/SVG export.',
    tags: [
      { id: 'small', zh: '小区域', en: 'Small' },
      { id: 'large', zh: '大疆域', en: 'Large' },
      { id: 'island', zh: '群岛/海岛', en: 'Island' },
      { id: 'peninsula', zh: '半岛', en: 'Peninsula' },
      { id: 'lake', zh: '内陆湖泊', en: 'Lake' },
      { id: 'highland', zh: '高原山脉', en: 'Highland' },
      { id: 'wetland', zh: '沼泽湿地', en: 'Wetland' },
      { id: 'civilized', zh: '繁华文明', en: 'Civilized' },
      { id: 'barren', zh: '荒芜贫瘠', en: 'Barren' },
      { id: 'evil', zh: '邪恶暗黑', en: 'Evil' },
      { id: 'safe', zh: '安宁安全', en: 'Safe' },
    ],
  },
}

export interface WatabouParams {
  seed: number
  tags: string[]
  villageWidth: number
  villageHeight: number
  citySize: number
  cityCitadel: boolean
  cityWalls: boolean
  cityPlaza: boolean
  cityRiver: boolean
  cityCoast: boolean
  cityGreens: boolean
  cityShantytown: boolean
}

export function buildWatabouUrl(kind: FantasyMapKind, params: WatabouParams): string {
  const spec = WATABOU_SPECS[kind]
  const qs = new URLSearchParams()
  qs.set('seed', String(params.seed))

  if (kind === 'city') {
    qs.set('size', String(params.citySize))
    qs.set('citadel', params.cityCitadel ? '1' : '0')
    qs.set('walls', params.cityWalls ? '1' : '0')
    qs.set('plaza', params.cityPlaza ? '1' : '0')
    qs.set('river', params.cityRiver ? '1' : '0')
    qs.set('coast', params.cityCoast ? '1' : '0')
    qs.set('greens', params.cityGreens ? '1' : '0')
    qs.set('shantytown', params.cityShantytown ? '1' : '0')
  } else {
    if (kind === 'village') {
      qs.set('width', String(params.villageWidth))
      qs.set('height', String(params.villageHeight))
    }
    if (params.tags.length > 0) {
      qs.set('tags', params.tags.join(','))
    }
  }

  return `${spec.baseUrl}?${qs.toString()}`
}
