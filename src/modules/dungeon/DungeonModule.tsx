import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Castle,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  Globe,
  Globe2,
  Home,
  Info,
  Map as MapIcon,
  Mountain,
  RefreshCw,
  Shuffle,
  Trees,
} from 'lucide-react'
import { PanZoomViewport } from '../../components/PanZoomViewport.tsx'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import { canvasToPngBlob, downloadBlob } from '../../core/imageUtils.ts'
import { useI18n } from '../../core/i18n.tsx'
import {
  exportDungeonJson,
  generateDungeon,
  randomSeedString,
  renderDungeonToCanvas,
  renderDungeonToSvg,
} from '../../lib/dungeonGenerator.ts'
import type {
  DungeonConfig,
  DungeonLayout,
  DungeonSize,
  DungeonTheme,
} from '../../lib/dungeonGenerator.ts'
import { generateFantasyMap } from '../../lib/fantasyMaps.ts'
import type { FantasyMapKind } from '../../lib/fantasyMaps.ts'
import { WATABOU_SPECS, buildWatabouUrl } from '../../lib/watabouEmbed.ts'

type EngineMode = 'live' | 'local'

interface LegendEntry {
  key: string
  labelZh: string
  labelEn: string
  icon: ReactNode
}

function randomNumericSeed(): number {
  return Math.floor(100000000 + Math.random() * 899999999)
}

function getLegendEntries(kind: FantasyMapKind, theme: DungeonTheme): LegendEntry[] {
  const accent = theme === 'parchment' ? '#9a3412' : theme === 'ink' ? '#4f46e5' : '#818cf8'
  const ink = theme === 'blueprint' || theme === 'pixel' ? '#e2e8f0' : '#221c17'
  const water = theme === 'blueprint' ? '#38bdf8' : theme === 'pixel' ? '#3b82f6' : '#8cb3c4'
  const tree = theme === 'pixel' ? '#2f6f4e' : theme === 'blueprint' ? '#3b6a7c' : '#8fa37e'

  if (kind === 'dungeon') {
    return [
      {
        key: 'entry',
        labelZh: '入口',
        labelEn: 'Entrance',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="2" y="4" width="16" height="12" rx="3" fill="#059669" />
            <polygon points="10,6.5 14,12.5 6,12.5" fill="#ffffff" />
          </svg>
        ),
      },
      {
        key: 'exit',
        labelZh: '下层出口',
        labelEn: 'Exit / Down',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="2" y="4" width="16" height="12" rx="3" fill={accent} />
            <polygon points="10,13.5 14,7.5 6,7.5" fill="#ffffff" />
          </svg>
        ),
      },
      {
        key: 'altar',
        labelZh: '祭坛',
        labelEn: 'Altar',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <polygon points="10,3 17,10 10,17 3,10" fill="none" stroke={accent} strokeWidth="1.8" />
          </svg>
        ),
      },
      {
        key: 'chest',
        labelZh: '宝箱',
        labelEn: 'Chest',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="3" y="5" width="14" height="10" fill="none" stroke={accent} strokeWidth="1.8" />
            <line x1="3" y1="10" x2="17" y2="10" stroke={accent} strokeWidth="1.6" />
          </svg>
        ),
      },
      {
        key: 'statue',
        labelZh: '雕像',
        labelEn: 'Statue',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="6" fill="none" stroke={accent} strokeWidth="1.8" />
            <line x1="6.5" y1="6.5" x2="13.5" y2="13.5" stroke={accent} strokeWidth="1.6" />
            <line x1="13.5" y1="6.5" x2="6.5" y2="13.5" stroke={accent} strokeWidth="1.6" />
          </svg>
        ),
      },
      {
        key: 'fountain',
        labelZh: '喷泉',
        labelEn: 'Fountain',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="6.5" fill="none" stroke={accent} strokeWidth="1.8" />
            <circle cx="10" cy="10" r="2.8" fill="none" stroke={accent} strokeWidth="1.6" />
          </svg>
        ),
      },
      {
        key: 'secret',
        labelZh: '暗门',
        labelEn: 'Secret Door',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <text x="10" y="14.5" textAnchor="middle" fontSize="13" fontWeight="bold" fontFamily="monospace" fill={accent}>
              S
            </text>
          </svg>
        ),
      },
      {
        key: 'door',
        labelZh: '普通门',
        labelEn: 'Door',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="3" y="7" width="14" height="6" fill="none" stroke={ink} strokeWidth="1.8" />
          </svg>
        ),
      },
      {
        key: 'barred',
        labelZh: '铁栅栏',
        labelEn: 'Barred Gate',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <line x1="2" y1="10" x2="18" y2="10" stroke={ink} strokeWidth="1.6" />
            <line x1="6" y1="6" x2="6" y2="14" stroke={ink} strokeWidth="1.6" />
            <line x1="10" y1="6" x2="10" y2="14" stroke={ink} strokeWidth="1.6" />
            <line x1="14" y1="6" x2="14" y2="14" stroke={ink} strokeWidth="1.6" />
          </svg>
        ),
      },
      {
        key: 'column',
        labelZh: '石柱',
        labelEn: 'Column',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="5.5" fill="none" stroke={ink} strokeWidth="2" />
          </svg>
        ),
      },
    ]
  }

  if (kind === 'cave') {
    return [
      {
        key: 'entry',
        labelZh: '洞口入口',
        labelEn: 'Cave Mouth',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="2" y="4" width="16" height="12" rx="3" fill="#059669" />
            <polygon points="10,6.5 14,12.5 6,12.5" fill="#ffffff" />
          </svg>
        ),
      },
      {
        key: 'exit',
        labelZh: '深处出口',
        labelEn: 'Deep Exit',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="2" y="4" width="16" height="12" rx="3" fill={accent} />
            <polygon points="10,13.5 14,7.5 6,7.5" fill="#ffffff" />
          </svg>
        ),
      },
      {
        key: 'rock',
        labelZh: '石笋 / 巨石',
        labelEn: 'Boulder',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="5.5" fill="#d6cfc2" stroke={ink} strokeWidth="1.6" />
          </svg>
        ),
      },
      {
        key: 'crystal',
        labelZh: '晶簇',
        labelEn: 'Crystal',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <polygon points="10,3 16,10 10,17 4,10" fill="none" stroke={accent} strokeWidth="1.8" />
          </svg>
        ),
      },
      {
        key: 'camp',
        labelZh: '营火点',
        labelEn: 'Campfire',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="6" fill="none" stroke={accent} strokeWidth="1.6" />
            <circle cx="10" cy="10" r="2.6" fill={accent} />
          </svg>
        ),
      },
      {
        key: 'water',
        labelZh: '地下水池',
        labelEn: 'Pool',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="3" y="4" width="14" height="12" rx="2" fill={water} stroke={ink} strokeWidth="1.2" />
          </svg>
        ),
      },
    ]
  }

  if (kind === 'dwelling') {
    return [
      {
        key: 'wall',
        labelZh: '石墙 / 隔墙',
        labelEn: 'Wall',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <line x1="3" y1="10" x2="17" y2="10" stroke={ink} strokeWidth="3.2" />
          </svg>
        ),
      },
      {
        key: 'door',
        labelZh: '门洞',
        labelEn: 'Doorway',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="3" y="7" width="14" height="6" fill="none" stroke={accent} strokeWidth="2" />
          </svg>
        ),
      },
      {
        key: 'furniture',
        labelZh: '家具 / 桌床',
        labelEn: 'Furniture',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="4" y="5" width="12" height="10" fill="#e2d9c8" stroke={accent} strokeWidth="1.5" />
          </svg>
        ),
      },
      {
        key: 'tree',
        labelZh: '庭院树木',
        labelEn: 'Garden Tree',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="6" fill={tree} stroke={ink} strokeWidth="1.4" />
          </svg>
        ),
      },
    ]
  }

  if (kind === 'village') {
    return [
      {
        key: 'house',
        labelZh: '村舍屋顶',
        labelEn: 'Cottage',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="3" y="5" width="14" height="10" fill="#c7a482" stroke={ink} strokeWidth="1.5" />
            <line x1="5" y1="10" x2="15" y2="10" stroke={ink} strokeWidth="1.2" />
          </svg>
        ),
      },
      {
        key: 'well',
        labelZh: '村口水井',
        labelEn: 'Village Well',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="5.5" fill={water} stroke={ink} strokeWidth="1.8" />
          </svg>
        ),
      },
      {
        key: 'field',
        labelZh: '农田耕地',
        labelEn: 'Crop Field',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="3" y="4" width="14" height="12" fill="#e5dcc8" stroke={ink} strokeWidth="1.2" />
            <line x1="5" y1="8" x2="15" y2="8" stroke={ink} strokeWidth="1" />
            <line x1="5" y1="12" x2="15" y2="12" stroke={ink} strokeWidth="1" />
          </svg>
        ),
      },
      {
        key: 'tree',
        labelZh: '林木',
        labelEn: 'Trees',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="6" fill={tree} stroke={ink} strokeWidth="1.4" />
          </svg>
        ),
      },
    ]
  }

  if (kind === 'city') {
    return [
      {
        key: 'keep',
        labelZh: '城堡主楼',
        labelEn: 'Citadel Keep',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="4" y="5" width="12" height="10" fill={accent} stroke={ink} strokeWidth="1.5" />
          </svg>
        ),
      },
      {
        key: 'gate',
        labelZh: '城门',
        labelEn: 'City Gate',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="5.5" fill={accent} stroke={ink} strokeWidth="1.6" />
          </svg>
        ),
      },
      {
        key: 'tower',
        labelZh: '城墙箭塔',
        labelEn: 'Bastion Tower',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <circle cx="10" cy="10" r="4.5" fill={ink} stroke={ink} strokeWidth="1.2" />
          </svg>
        ),
      },
      {
        key: 'block',
        labelZh: '街区建筑',
        labelEn: 'Ward Block',
        icon: (
          <svg viewBox="0 0 20 20" className="h-4 w-4">
            <rect x="4" y="6" width="12" height="8" fill="#c7a482" stroke={ink} strokeWidth="1.3" />
          </svg>
        ),
      },
    ]
  }

  return [
    {
      key: 'capital',
      labelZh: '王都',
      labelEn: 'Capital',
      icon: (
        <svg viewBox="0 0 20 20" className="h-4 w-4">
          <rect x="5" y="5" width="10" height="10" fill={accent} stroke={ink} strokeWidth="1.4" />
        </svg>
      ),
    },
    {
      key: 'town',
      labelZh: '城镇聚落',
      labelEn: 'Settlement',
      icon: (
        <svg viewBox="0 0 20 20" className="h-4 w-4">
          <circle cx="10" cy="10" r="4.5" fill={ink} />
        </svg>
      ),
    },
    {
      key: 'peak',
      labelZh: '山脉',
      labelEn: 'Mountains',
      icon: (
        <svg viewBox="0 0 20 20" className="h-4 w-4">
          <polygon points="3,15 10,4 17,15" fill="none" stroke={ink} strokeWidth="1.6" />
        </svg>
      ),
    },
    {
      key: 'forest',
      labelZh: '森林',
      labelEn: 'Forest',
      icon: (
        <svg viewBox="0 0 20 20" className="h-4 w-4">
          <circle cx="10" cy="10" r="5.5" fill={tree} stroke={ink} strokeWidth="1.3" />
        </svg>
      ),
    },
    {
      key: 'route',
      labelZh: '商道',
      labelEn: 'Trade Route',
      icon: (
        <svg viewBox="0 0 20 20" className="h-4 w-4">
          <line x1="2" y1="10" x2="18" y2="10" stroke={accent} strokeWidth="2" strokeDasharray="3 3" />
        </svg>
      ),
    },
  ]
}

export function DungeonModule() {
  const { lang, tr } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const [engineMode, setEngineMode] = useState<EngineMode>('local')
  const [mapKind, setMapKind] = useState<FantasyMapKind>('dungeon')

  // Live Watabou embed parameters
  const [liveSeed, setLiveSeed] = useState<number>(() => randomNumericSeed())
  const [selectedTags, setSelectedTags] = useState<Record<FantasyMapKind, string[]>>({
    dungeon: ['medium', 'backdoor'],
    cave: ['entrance'],
    dwelling: [],
    village: ['river', 'organic'],
    city: [],
    realm: ['highland', 'civilized'],
  })
  const [villageWidth, setVillageWidth] = useState(600)
  const [villageHeight, setVillageHeight] = useState(500)
  const [citySize, setCitySize] = useState(24)
  const [cityCitadel, setCityCitadel] = useState(true)
  const [cityWalls, setCityWalls] = useState(true)
  const [cityPlaza, setCityPlaza] = useState(true)
  const [cityRiver, setCityRiver] = useState(true)
  const [cityCoast, setCityCoast] = useState(false)
  const [cityGreens, setCityGreens] = useState(true)
  const [cityShantytown, setCityShantytown] = useState(true)
  const [iframeKey, setIframeKey] = useState(0)

  // Local offline engine state
  const [localSeed, setLocalSeed] = useState<string>('DNG-A7K9X2')
  const [size, setSize] = useState<DungeonSize>('medium')
  const [layout, setLayout] = useState<DungeonLayout>('symmetric')
  const [theme, setTheme] = useState<DungeonTheme>('parchment')
  const [water, setWater] = useState(true)
  const [columns, setColumns] = useState(true)
  const [secretDoors, setSecretDoors] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [showHatching, setShowHatching] = useState(true)
  const [handDrawn, setHandDrawn] = useState(true)
  const [showLabels, setShowLabels] = useState(true)

  const liveSpec = WATABOU_SPECS[mapKind]
  const currentTags = selectedTags[mapKind]

  const liveUrl = useMemo(
    () =>
      buildWatabouUrl(mapKind, {
        seed: liveSeed,
        tags: currentTags,
        villageWidth,
        villageHeight,
        citySize,
        cityCitadel,
        cityWalls,
        cityPlaza,
        cityRiver,
        cityCoast,
        cityGreens,
        cityShantytown,
      }),
    [
      mapKind,
      liveSeed,
      currentTags,
      villageWidth,
      villageHeight,
      citySize,
      cityCitadel,
      cityWalls,
      cityPlaza,
      cityRiver,
      cityCoast,
      cityGreens,
      cityShantytown,
    ],
  )

  const toggleLiveTag = (tagId: string) => {
    setSelectedTags((prev) => {
      const list = prev[mapKind]
      const next = list.includes(tagId) ? list.filter((t) => t !== tagId) : [...list, tagId]
      return { ...prev, [mapKind]: next }
    })
  }

  // Local offline generation (computed only when in local mode)
  const dungeonConfig = useMemo<DungeonConfig>(
    () => ({
      seed: localSeed,
      size,
      layout,
      theme,
      water,
      columns,
      secretDoors,
      showGrid,
      showHatching,
      handDrawn,
      showLabels,
    }),
    [localSeed, size, layout, theme, water, columns, secretDoors, showGrid, showHatching, handDrawn, showLabels],
  )

  const dungeon = useMemo(
    () => (engineMode === 'local' && mapKind === 'dungeon' ? generateDungeon(dungeonConfig) : null),
    [engineMode, mapKind, dungeonConfig],
  )

  const fantasyMap = useMemo(
    () =>
      engineMode === 'local' && mapKind !== 'dungeon'
        ? generateFantasyMap(mapKind, dungeonConfig, lang)
        : null,
    [engineMode, mapKind, dungeonConfig, lang],
  )

  const canvasDims = useMemo(() => {
    if (mapKind === 'dungeon' && dungeon) {
      const cell = theme === 'pixel' ? 16 : 24
      return {
        w: dungeon.width * cell + cell * 4,
        h: dungeon.height * cell + Math.round(cell * 4.7),
      }
    }
    if (fantasyMap) {
      return { w: fantasyMap.width, h: fantasyMap.height }
    }
    return { w: 920, h: 640 }
  }, [mapKind, dungeon, fantasyMap, theme])

  useEffect(() => {
    if (engineMode !== 'local') return
    const canvas = canvasRef.current
    if (!canvas) return
    if (mapKind === 'dungeon' && dungeon) {
      renderDungeonToCanvas(canvas, dungeon, dungeonConfig, lang)
    } else if (fantasyMap) {
      fantasyMap.draw(canvas)
    }
  }, [engineMode, mapKind, dungeon, fantasyMap, dungeonConfig, lang])

  const handleRoll = () => {
    if (engineMode === 'live') {
      setLiveSeed(randomNumericSeed())
    } else {
      setLocalSeed(randomSeedString())
    }
  }

  const handleExportPng = async () => {
    if (!canvasRef.current) return
    const blob = await canvasToPngBlob(canvasRef.current)
    downloadBlob(blob, `${localSeed.toLowerCase()}_${mapKind}_${theme}.png`)
  }

  const handleExportSvg = () => {
    const svg =
      mapKind === 'dungeon' && dungeon
        ? renderDungeonToSvg(dungeon, dungeonConfig, lang)
        : (fantasyMap?.svg ?? '')
    if (!svg) return
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    downloadBlob(blob, `${localSeed.toLowerCase()}_${mapKind}_${theme}.svg`)
  }

  const handleExportJson = () => {
    const json =
      mapKind === 'dungeon' && dungeon
        ? exportDungeonJson(dungeon)
        : JSON.stringify(fantasyMap?.json ?? {}, null, 2)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    downloadBlob(blob, `${localSeed.toLowerCase()}_${mapKind}.json`)
  }

  const mapTitle =
    mapKind === 'dungeon' && dungeon
      ? lang === 'zh'
        ? dungeon.titleZh
        : dungeon.titleEn
      : fantasyMap
        ? lang === 'zh'
          ? fantasyMap.titleZh
          : fantasyMap.titleEn
        : ''

  const mapMeta =
    mapKind === 'dungeon' && dungeon
      ? `${dungeon.rooms.length} ${tr('房间', 'rooms')} · ${dungeon.doors.length} ${tr('门', 'doors')} · ${dungeon.width}×${dungeon.height}`
      : fantasyMap
        ? lang === 'zh'
          ? fantasyMap.summaryZh
          : fantasyMap.summaryEn
        : ''

  const legendEntries = useMemo(() => getLegendEntries(mapKind, theme), [mapKind, theme])

  const mapTabs: { id: FantasyMapKind; zh: string; en: string; icon: typeof MapIcon }[] = [
    { id: 'dungeon', zh: '地牢', en: 'Dungeon', icon: MapIcon },
    { id: 'cave', zh: '洞穴 / 林地', en: 'Cave / Glade', icon: Mountain },
    { id: 'dwelling', zh: '宅邸 / 建筑', en: 'Dwelling', icon: Home },
    { id: 'village', zh: '村庄', en: 'Village', icon: Trees },
    { id: 'city', zh: '城镇', en: 'City', icon: Castle },
    { id: 'realm', zh: '疆域', en: 'Realm', icon: Globe2 },
  ]

  return (
    <div className="space-y-4">
      {/* Top Bar: 6 Map Types + Live/Local Engine Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-1 p-2.5 shadow-xs">
        <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap">
          {mapTabs.map((tab) => {
            const Icon = tab.icon
            const active = mapKind === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMapKind(tab.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-accent text-white shadow-xs'
                    : 'border border-line bg-surface-0 text-ink-muted hover:border-accent/45 hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{lang === 'zh' ? tab.zh : tab.en}</span>
              </button>
            )
          })}
        </div>

        {/* Engine Switcher: Local Offline (default) vs Watabou Live */}
        <div className="flex items-center gap-1 rounded-lg bg-surface-2 p-1">
          <button
            type="button"
            onClick={() => setEngineMode('local')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              engineMode === 'local'
                ? 'bg-accent text-white shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>{tr('本地离线（含像素瓦片）', 'Local Offline')}</span>
          </button>
          <button
            type="button"
            onClick={() => setEngineMode('live')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              engineMode === 'live'
                ? 'bg-accent text-white shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{tr('原版在线（完整 3D/SVG）', 'Watabou Live')}</span>
          </button>
        </div>
      </div>

      {/* Main Workspace */}
      {engineMode === 'live' ? (
        <div className="grid gap-4 lg:grid-cols-[310px_1fr] items-start">
          {/* Left: Chinese Parameter Console for Watabou Live */}
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-surface-1 p-3 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-[13px] font-medium text-ink-muted">
                <span>{tr('随机种子 (Seed)', 'Random Seed')}</span>
                <span className="font-mono text-[12px] text-ink-dim">URL Sync</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={liveSeed}
                  onChange={(e) => setLiveSeed(Math.max(1, Number(e.target.value) || 1))}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface-0 px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRoll}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>{tr('随机重抽', 'Roll')}</span>
                </button>
              </div>
            </div>

            {mapKind === 'village' && (
              <ControlCard
                step="1"
                title={tr('村庄地图尺寸', 'Village Dimensions')}
                subtitle={tr('对应原版 Width × Height 参数', 'Maps directly to width & height URL params')}
              >
                <div className="grid grid-cols-2 gap-2">
                  <FieldRow label={tr('宽度 (px)', 'Width')}>
                    <input
                      type="number"
                      min={300}
                      max={1500}
                      step={50}
                      value={villageWidth}
                      onChange={(e) => setVillageWidth(Math.max(300, Math.min(1500, Number(e.target.value) || 600)))}
                      className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                    />
                  </FieldRow>
                  <FieldRow label={tr('高度 (px)', 'Height')}>
                    <input
                      type="number"
                      min={300}
                      max={1500}
                      step={50}
                      value={villageHeight}
                      onChange={(e) => setVillageHeight(Math.max(300, Math.min(1500, Number(e.target.value) || 500)))}
                      className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                    />
                  </FieldRow>
                </div>
              </ControlCard>
            )}

            {mapKind === 'city' ? (
              <ControlCard
                step="1"
                title={tr('城镇规模与地貌开关', 'City Size & Features')}
                subtitle={tr('对应原版城镇 URL 参数', 'Maps directly to city-generator params')}
              >
                <FieldRow label={tr('城镇规模 (Size)', 'City Size')} value={`${citySize}`}>
                  <input
                    type="range"
                    min={10}
                    max={45}
                    step={1}
                    value={citySize}
                    onChange={(e) => setCitySize(Number(e.target.value))}
                    className="w-full"
                  />
                </FieldRow>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {(
                    [
                      [cityCitadel, setCityCitadel, tr('城堡主楼', 'Citadel')],
                      [cityWalls, setCityWalls, tr('环城城墙', 'City Walls')],
                      [cityPlaza, setCityPlaza, tr('中心广场', 'Plaza')],
                      [cityRiver, setCityRiver, tr('穿城河流', 'River')],
                      [cityCoast, setCityCoast, tr('临海海岸', 'Coast')],
                      [cityGreens, setCityGreens, tr('城内绿地', 'Greens')],
                      [cityShantytown, setCityShantytown, tr('城外棚户区', 'Shantytown')],
                    ] as const
                  ).map(([checked, setter, label]) => (
                    <label key={label} className="flex items-center gap-1.5 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setter(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </ControlCard>
            ) : (
              <ControlCard
                step={mapKind === 'village' ? '2' : '1'}
                title={tr('原版地形与风格 Tags', 'Generator Tags')}
                subtitle={tr('勾选后实时同步给右侧原版生成器', 'Selected tags sync live to the generator')}
              >
                <div className="flex flex-wrap gap-1.5">
                  {liveSpec.tags.map((tag) => {
                    const active = currentTags.includes(tag.id)
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => toggleLiveTag(tag.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[13px] font-medium transition-colors ${
                          active
                            ? 'border-accent bg-accent text-white shadow-xs'
                            : 'border-line bg-surface-0 text-ink-muted hover:border-accent/50 hover:text-ink'
                        }`}
                        title={tag.id}
                      >
                        {lang === 'zh' ? tag.zh : tag.en}
                      </button>
                    )
                  })}
                </div>
                {currentTags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTags((prev) => ({ ...prev, [mapKind]: [] }))}
                    className="text-[13px] font-medium text-accent hover:underline"
                  >
                    {tr('清空已选 Tags（纯随机）', 'Clear tags (pure random)')}
                  </button>
                )}
              </ControlCard>
            )}

            {/* Quick Guide & External Fullscreen Link */}
            <div className="rounded-xl border border-line bg-surface-1 p-3.5 text-xs text-ink-muted space-y-2.5 shadow-xs">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <p className="leading-relaxed">
                  {lang === 'zh' ? liveSpec.tipZh : liveSpec.tipEn}
                </p>
              </div>
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-0 px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent/60 hover:text-accent"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{tr('在新标签页全屏打开原版', 'Open Fullscreen in New Tab')}</span>
              </a>
            </div>
          </div>

          {/* Right: Live Watabou Embedded Stage */}
          <section className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface-1 shadow-xs min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/80 px-3.5 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-ink">
                  {lang === 'zh' ? liveSpec.titleZh : liveSpec.titleEn}
                </span>
                <span className="truncate font-mono text-[12px] text-ink-dim">
                  seed={liveSeed}
                  {currentTags.length > 0 ? ` · ${currentTags.join(', ')}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRoll}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-1 px-2 py-1 font-mono text-[12px] text-ink-muted hover:border-accent/50 hover:text-accent"
                >
                  <Shuffle className="h-3 w-3" />
                  <span>{tr('换一张', 'Reroll')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIframeKey((k) => k + 1)}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-1 px-2 py-1 font-mono text-[12px] text-ink-muted hover:border-accent/50 hover:text-accent"
                  title={tr('重载原版画布', 'Reload embed')}
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{tr('刷新', 'Reload')}</span>
                </button>
                <a
                  href={liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-1 px-2 py-1 font-mono text-[12px] text-ink-muted hover:border-accent/50 hover:text-accent"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{tr('全屏', 'Open')}</span>
                </a>
              </div>
            </div>

            <div className="relative h-[680px] w-full bg-surface-0">
              <iframe
                key={`${mapKind}-${iframeKey}-${liveUrl}`}
                src={liveUrl}
                title={liveSpec.titleEn}
                className="h-full w-full border-0"
                allow="clipboard-write"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-0 px-3.5 py-1.5 font-mono text-[12px] text-ink-dim">
              <span>
                {tr(
                  '提示：在画布内点击右键可导出高清 PNG / 完整 SVG / JSON / 3D，滚轮缩放、拖拽平移',
                  'Tip: Right-click inside the map to export PNG / SVG / JSON / 3D; scroll to zoom, drag to pan',
                )}
              </span>
              <span>watabou.github.io</span>
            </div>
          </section>
        </div>
      ) : (
        /* Local Offline Mode (with fixed Dungeon & Cave Entrance/Exit + PanZoom + Visual SVG Legend) */
        <div className="grid gap-4 lg:grid-cols-[310px_1fr] items-start">
          {/* Left Controls */}
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-surface-1 p-3 shadow-xs">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={localSeed}
                  onChange={(e) => setLocalSeed(e.target.value)}
                  placeholder="Seed…"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface-0 px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRoll}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>{tr('随机生成', 'Roll')}</span>
                </button>
              </div>
            </div>

            <ControlCard
              step="1"
              title={tr('结构与规模', 'Structure & Scale')}
              subtitle={tr('100% 本地离线运算，支持像素瓦片', '100% offline with pixel tile support')}
            >
              {mapKind === 'dungeon' && (
                <FieldRow label={tr('布局风格', 'Layout Style')}>
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-line bg-surface-0 p-0.5">
                    {(
                      [
                        ['symmetric', tr('对称大殿', 'Symmetric')],
                        ['classic', tr('经典地牢', 'Classic')],
                        ['labyrinth', tr('迷宫回廊', 'Labyrinth')],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setLayout(val)}
                        className={`rounded py-1 text-[13px] font-medium ${
                          layout === val ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </FieldRow>
              )}

              <FieldRow label={tr('地图尺寸', 'Map Size')}>
                <div className="grid grid-cols-3 gap-1 rounded-md border border-line bg-surface-0 p-0.5">
                  {(
                    [
                      ['small', tr('小型', 'Small')],
                      ['medium', tr('中型', 'Medium')],
                      ['large', tr('大型', 'Large')],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSize(val)}
                      className={`rounded py-1 text-[13px] font-medium ${
                        size === val ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </FieldRow>

              <div className="space-y-1.5 pt-1">
                {mapKind !== 'dwelling' && (
                  <label className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={water}
                      onChange={(e) => setWater(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span>
                      {mapKind === 'realm'
                        ? tr('显示海洋与浅滩', 'Show Ocean & Shallows')
                        : mapKind === 'village' || mapKind === 'city'
                          ? tr('流经河流', 'River / Waterway')
                          : tr('地下水池', 'Underground Water')}
                    </span>
                  </label>
                )}

                {mapKind === 'dungeon' && (
                  <>
                    <label className="flex items-center gap-2 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={columns}
                        onChange={(e) => setColumns(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      <span>{tr('大厅立柱阵列', 'Hallway Columns')}</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={secretDoors}
                        onChange={(e) => setSecretDoors(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      <span>{tr('暗门与铁栅栏门', 'Secret & Barred Doors')}</span>
                    </label>
                  </>
                )}
              </div>
            </ControlCard>

            <ControlCard
              step="2"
              title={tr('纸面与渲染风格', 'Visual & Paper Style')}
              subtitle={tr('手绘跑团纸面或像素瓦片风格', 'Tabletop ink or pixel tiles')}
            >
              <FieldRow label={tr('视觉主题', 'Theme')}>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['parchment', tr('羊皮纸手绘', 'Parchment')],
                      ['ink', tr('黑白墨水', 'Ink & Paper')],
                      ['blueprint', tr('暗黑蓝图', 'Blueprint')],
                      ['pixel', tr('像素瓦片', 'Pixel Tiles')],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTheme(val)}
                      className={`rounded-lg border px-2 py-1.5 text-[13px] font-medium transition-colors ${
                        theme === val
                          ? 'border-accent bg-accent text-white'
                          : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </FieldRow>

              <div className="space-y-1.5 pt-1">
                {(mapKind === 'dungeon' || mapKind === 'cave') && (
                  <>
                    <label className="flex items-center gap-2 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={showHatching}
                        disabled={theme === 'pixel'}
                        onChange={(e) => setShowHatching(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      <span>{tr('墙体交叉排线阴影', 'Wall Cross-Hatching')}</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={handDrawn}
                        disabled={theme === 'pixel'}
                        onChange={(e) => setHandDrawn(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      <span>{tr('手绘针管笔微抖动描边', 'Hand-Drawn Ink Jitter')}</span>
                    </label>
                  </>
                )}

                {(mapKind === 'dungeon' || mapKind === 'cave' || mapKind === 'dwelling') && (
                  <label className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={showGrid}
                      onChange={(e) => setShowGrid(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span>{tr('显示地面方格网格', 'Show Floor Grid')}</span>
                  </label>
                )}

                <label className="flex items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={showLabels}
                    onChange={(e) => setShowLabels(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  <span>{tr('显示标题、标注与指北针', 'Title, Labels & Compass')}</span>
                </label>
              </div>
            </ControlCard>

            {/* Export Buttons */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleExportPng}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tr('导出高清地图 PNG', 'Export High-Res PNG')}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-1 px-3 py-2 text-xs font-medium text-ink hover:border-accent/60 hover:text-accent"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>{tr('无损 SVG', 'Vector SVG')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-1 px-3 py-2 text-xs font-medium text-ink hover:border-accent/60 hover:text-accent"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  <span>{tr('关卡 JSON', 'Level JSON')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Clipped Pan/Zoom Viewport + Visual SVG Legend + Room Index */}
          <div className="space-y-4 min-w-0">
            <PanZoomViewport
              title={mapTitle}
              meta={mapMeta}
              contentWidth={canvasDims.w}
              contentHeight={canvasDims.h}
              defaultBackdrop="gray"
              defaultPixelated={theme === 'pixel'}
              heightClass="h-[560px]"
              headerRight={
                <button
                  type="button"
                  onClick={handleRoll}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-1 px-2 py-1 font-mono text-[12px] text-ink-muted hover:border-accent/50 hover:text-accent"
                  title={tr('换一张随机地图', 'Generate new seed')}
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{tr('换一张', 'Reroll')}</span>
                </button>
              }
              footerLeft={`SEED ${localSeed}`}
              footerRight={`${mapKind.toUpperCase()} · ${theme.toUpperCase()}`}
            >
              {({ pixelated }) => (
                <canvas
                  ref={canvasRef}
                  width={canvasDims.w}
                  height={canvasDims.h}
                  className={`block rounded-md shadow-md ${
                    pixelated || theme === 'pixel' ? 'pixelated' : ''
                  }`}
                />
              )}
            </PanZoomViewport>

            {/* Visual SVG Icon Legend */}
            <section className="rounded-xl border border-line bg-surface-1 p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-ink">
                  {tr('图例说明', 'Map Legend')}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {legendEntries.map((item) => (
                    <span
                      key={item.key}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-0 px-2.5 py-1 text-[13px] font-medium text-ink"
                    >
                      <span className="flex items-center justify-center">{item.icon}</span>
                      <span>{lang === 'zh' ? item.labelZh : item.labelEn}</span>
                    </span>
                  ))}
                </div>
              </div>

              {mapKind === 'dungeon' && dungeon && (
                <div className="border-t border-line/70 pt-3">
                  <div className="mb-2 text-[13px] font-medium text-ink-dim">
                    {tr('房间编号与尺寸（导出 JSON 同步包含）', 'Room Index & Size (Included in JSON)')}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {dungeon.rooms.map((room) => (
                      <div
                        key={room.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line/80 bg-surface-0 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-accent text-[12px] font-mono font-bold text-white">
                            {room.id}
                          </span>
                          <span className="truncate font-medium text-ink">
                            {lang === 'zh' ? room.roleZh : room.roleEn}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[12px] text-ink-dim">
                          {room.w}×{room.h}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
