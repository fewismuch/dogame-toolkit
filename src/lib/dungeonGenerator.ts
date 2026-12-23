/**
 * Pure TypeScript procedural dungeon generator & hand-drawn / pixel renderer.
 * Supports deterministic seeds, symmetric/classic/labyrinth layouts,
 * Dyson-style cross-hatching, hand-drawn ink outlines, Canvas 2D rendering,
 * standalone SVG export, and engine-ready JSON grid export.
 */

export type DungeonSize = 'small' | 'medium' | 'large'
export type DungeonLayout = 'symmetric' | 'classic' | 'labyrinth'
export type DungeonTheme = 'parchment' | 'ink' | 'blueprint' | 'pixel'

export const TILE = {
  VOID: 0,
  FLOOR: 1,
  CORRIDOR: 2,
  WATER: 3,
  COLUMN: 4,
} as const

export type TileValue = (typeof TILE)[keyof typeof TILE]

export interface DungeonConfig {
  seed: string
  size: DungeonSize
  layout: DungeonLayout
  theme: DungeonTheme
  water: boolean
  columns: boolean
  secretDoors: boolean
  showGrid: boolean
  showHatching: boolean
  handDrawn: boolean
  showLabels: boolean
}

export interface DungeonRoom {
  id: number
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  roleZh: string
  roleEn: string
}

export interface DungeonDoor {
  x: number
  y: number
  orientation: 'h' | 'v'
  kind: 'normal' | 'barred' | 'secret'
}

export interface DungeonStair {
  x: number
  y: number
  direction: 'up' | 'down'
  orientation: 'h' | 'v'
}

export interface DungeonProp {
  x: number
  y: number
  kind: 'altar' | 'chest' | 'statue' | 'fountain'
}

export interface DungeonData {
  seed: string
  width: number
  height: number
  titleZh: string
  titleEn: string
  grid: TileValue[][]
  rooms: DungeonRoom[]
  doors: DungeonDoor[]
  stairs: DungeonStair[]
  props: DungeonProp[]
}

const SIZE_DIMS: Record<DungeonSize, { w: number; h: number }> = {
  small: { w: 29, h: 21 },
  medium: { w: 41, h: 29 },
  large: { w: 53, h: 37 },
}

const TITLE_PREFIXES: [string, string][] = [
  ['幽暗', 'Shadow'],
  ['沉没', 'Sunken'],
  ['灰烬', 'Ashen'],
  ['遗忘', 'Forgotten'],
  ['深渊', 'Abyssal'],
  ['古铁', 'Iron'],
  ['猩红', 'Crimson'],
  ['苍白', 'Pale'],
  ['低语', 'Whispering'],
  ['黑曜', 'Obsidian'],
]

const TITLE_NOUNS: [string, string][] = [
  ['地穴', 'Crypt'],
  ['圣所', 'Sanctum'],
  ['迷窟', 'Catacombs'],
  ['要塞', 'Keep'],
  ['墓廊', 'Vault'],
  ['神殿', 'Temple'],
  ['矿坑', 'Delve'],
  ['牢狱', 'Oubliette'],
]

const ROOM_ROLES: [string, string][] = [
  ['守卫室', 'Guardroom'],
  ['石棺墓室', 'Crypt'],
  ['军械库', 'Armory'],
  ['古老祭坛', 'Shrine'],
  ['秘法书库', 'Scriptorium'],
  ['地下蓄水池', 'Cistern'],
  ['藏宝库', 'Treasury'],
  ['议事厅', 'Council Hall'],
  ['刑讯室', 'Gaol'],
  ['炼金工坊', 'Alchemist Lab'],
]

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function createRng(seed: string): () => number {
  let a = hashString(seed || 'DOGAME') || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

function isWalkable(tile: TileValue): boolean {
  return tile !== TILE.VOID
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  pad = 1,
): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  )
}

function carveRect(
  grid: TileValue[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tile: TileValue = TILE.FLOOR,
) {
  const height = grid.length
  const width = grid[0].length
  for (let yy = Math.max(2, y); yy < Math.min(height - 2, y + h); yy++) {
    for (let xx = Math.max(2, x); xx < Math.min(width - 2, x + w); xx++) {
      grid[yy][xx] = tile
    }
  }
}

function carveCorridor(
  grid: TileValue[][],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  horizontalFirst: boolean,
) {
  const paint = (x: number, y: number) => {
    if (y >= 2 && y < grid.length - 2 && x >= 2 && x < grid[0].length - 2) {
      if (grid[y][x] === TILE.VOID) grid[y][x] = TILE.CORRIDOR
    }
  }
  let x = x1
  let y = y1
  if (horizontalFirst) {
    while (x !== x2) {
      paint(x, y)
      x += x < x2 ? 1 : -1
    }
    while (y !== y2) {
      paint(x, y)
      y += y < y2 ? 1 : -1
    }
  } else {
    while (y !== y2) {
      paint(x, y)
      y += y < y2 ? 1 : -1
    }
    while (x !== x2) {
      paint(x, y)
      x += x < x2 ? 1 : -1
    }
  }
  paint(x2, y2)
}

export function randomSeedString(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return `DNG-${out}`
}

export function generateDungeon(config: DungeonConfig): DungeonData {
  const { w: width, h: height } = SIZE_DIMS[config.size]
  const rng = createRng(`${config.seed}|${config.size}|${config.layout}`)
  const grid: TileValue[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => TILE.VOID),
  )

  const rawRooms: { x: number; y: number; w: number; h: number }[] = []

  const tryAddRoom = (x: number, y: number, w: number, h: number, pad = 1): boolean => {
    if (x < 3 || y < 3 || x + w > width - 3 || y + h > height - 3) return false
    const candidate = { x, y, w, h }
    for (const r of rawRooms) {
      if (rectsOverlap(candidate, r, pad)) return false
    }
    rawRooms.push(candidate)
    return true
  }

  const midX = Math.floor(width / 2)
  const midY = Math.floor(height / 2)

  if (config.layout === 'symmetric') {
    // 1. Entrance hall near bottom center
    const entW = randInt(rng, 2, 3) * 2 + 1
    const entH = randInt(rng, 1, 2) * 2 + 1
    tryAddRoom(midX - Math.floor(entW / 2), height - entH - 3, entW, entH, 1)

    // 2. Central grand hall
    const hallW = randInt(rng, 3, 4) * 2 + 1
    const hallH = randInt(rng, 2, 3) * 2 + 1
    tryAddRoom(midX - Math.floor(hallW / 2), midY - Math.floor(hallH / 2), hallW, hallH, 1)

    // 3. Top sanctum / boss chamber
    const bossW = randInt(rng, 2, 4) * 2 + 1
    const bossH = randInt(rng, 2, 3) * 2 + 1
    tryAddRoom(midX - Math.floor(bossW / 2), 3, bossW, bossH, 1)

    // 4. Mirrored left/right wing rooms
    const pairTarget = config.size === 'small' ? 3 : config.size === 'medium' ? 5 : 7
    let pairs = 0
    for (let attempt = 0; attempt < 180 && pairs < pairTarget; attempt++) {
      const rw = randInt(rng, 3, 7)
      const rh = randInt(rng, 3, 6)
      const rx = randInt(rng, 3, Math.max(3, midX - rw - 2))
      const ry = randInt(rng, 3, height - rh - 3)
      const mirrorX = width - rx - rw
      const left = { x: rx, y: ry, w: rw, h: rh }
      const right = { x: mirrorX, y: ry, w: rw, h: rh }
      if (
        mirrorX >= 3 &&
        mirrorX + rw <= width - 3 &&
        !rectsOverlap(left, right, 2) &&
        !rawRooms.some((r) => rectsOverlap(left, r, 1) || rectsOverlap(right, r, 1))
      ) {
        rawRooms.push(left, right)
        pairs++
      }
    }

    // 5. 1-2 asymmetric side chambers for organic tabletop feel
    for (let attempt = 0; attempt < 60 && rawRooms.length < pairTarget * 2 + 5; attempt++) {
      const rw = randInt(rng, 3, 5)
      const rh = randInt(rng, 3, 5)
      const rx = randInt(rng, 3, width - rw - 3)
      const ry = randInt(rng, 3, height - rh - 3)
      tryAddRoom(rx, ry, rw, rh, 1)
    }
  } else {
    const targetRooms =
      config.layout === 'labyrinth'
        ? config.size === 'small'
          ? 7
          : config.size === 'medium'
            ? 11
            : 15
        : config.size === 'small'
          ? 9
          : config.size === 'medium'
            ? 14
            : 20

    const maxW = config.layout === 'labyrinth' ? 6 : 9
    const maxH = config.layout === 'labyrinth' ? 5 : 7
    const pad = config.layout === 'labyrinth' ? 2 : 1

    for (let attempt = 0; attempt < 350 && rawRooms.length < targetRooms; attempt++) {
      const rw = randInt(rng, 3, maxW)
      const rh = randInt(rng, 3, maxH)
      const rx = randInt(rng, 3, width - rw - 3)
      const ry = randInt(rng, 3, height - rh - 3)
      tryAddRoom(rx, ry, rw, rh, pad)
    }
  }

  // Fallback guarantee: at least 2 rooms
  if (rawRooms.length === 0) {
    rawRooms.push({ x: midX - 3, y: midY - 2, w: 7, h: 5 })
  }

  // Carve rooms into grid
  for (const r of rawRooms) {
    carveRect(grid, r.x, r.y, r.w, r.h, TILE.FLOOR)
  }

  // Build room objects
  const rooms: DungeonRoom[] = rawRooms.map((r, idx) => {
    const role =
      idx === 0
        ? (['入口前厅', 'Entrance Hall'] as [string, string])
        : idx === rawRooms.length - 1
          ? (['深渊圣殿', 'Inner Sanctum'] as [string, string])
          : ROOM_ROLES[Math.floor(rng() * ROOM_ROLES.length)]
    return {
      id: idx + 1,
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      cx: Math.floor(r.x + r.w / 2),
      cy: Math.floor(r.y + r.h / 2),
      roleZh: role[0],
      roleEn: role[1],
    }
  })

  // Connect rooms using Prim's MST for clean, non-spaghetti corridors
  const connected = new Set<number>([0])
  const edges: [number, number][] = []
  while (connected.size < rooms.length) {
    let bestA = 0
    let bestB = 0
    let bestDist = Infinity
    for (const a of connected) {
      for (let b = 0; b < rooms.length; b++) {
        if (connected.has(b)) continue
        const d = Math.hypot(rooms[a].cx - rooms[b].cx, rooms[a].cy - rooms[b].cy)
        if (d < bestDist) {
          bestDist = d
          bestA = a
          bestB = b
        }
      }
    }
    connected.add(bestB)
    edges.push([bestA, bestB])
  }

  // Add extra tactical loops (more loops for labyrinth & symmetric)
  const extraLoops =
    config.layout === 'labyrinth'
      ? Math.max(3, Math.floor(rooms.length * 0.45))
      : Math.max(1, Math.floor(rooms.length * 0.25))

  for (let i = 0; i < extraLoops; i++) {
    const a = randInt(rng, 0, rooms.length - 1)
    let closest = -1
    let minD = Infinity
    for (let b = 0; b < rooms.length; b++) {
      if (a === b) continue
      if (edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a))) continue
      const d = Math.hypot(rooms[a].cx - rooms[b].cx, rooms[a].cy - rooms[b].cy)
      if (d < minD) {
        minD = d
        closest = b
      }
    }
    if (closest >= 0) edges.push([a, closest])
  }

  for (const [aIdx, bIdx] of edges) {
    const a = rooms[aIdx]
    const b = rooms[bIdx]
    carveCorridor(grid, a.cx, a.cy, b.cx, b.cy, rng() > 0.5)
  }

  // Optional water pools / underground stream
  if (config.water) {
    const waterRoomCandidates = rooms.filter((r, i) => i > 0 && r.w >= 5 && r.h >= 4)
    const poolCount = Math.min(waterRoomCandidates.length, config.size === 'large' ? 2 : 1)
    for (let i = 0; i < poolCount; i++) {
      const r = waterRoomCandidates[Math.floor(rng() * waterRoomCandidates.length)]
      const pw = Math.max(2, r.w - 2)
      const ph = Math.max(2, r.h - 2)
      const px = r.x + Math.floor((r.w - pw) / 2)
      const py = r.y + Math.floor((r.h - ph) / 2)
      for (let yy = py; yy < py + ph; yy++) {
        for (let xx = px; xx < px + pw; xx++) {
          if (grid[yy][xx] === TILE.FLOOR) grid[yy][xx] = TILE.WATER
        }
      }
    }
  }

  // Optional columns inside larger rooms
  if (config.columns) {
    for (const r of rooms) {
      if (r.w >= 5 && r.h >= 5) {
        const spots = [
          [r.x + 1, r.y + 1],
          [r.x + r.w - 2, r.y + 1],
          [r.x + 1, r.y + r.h - 2],
          [r.x + r.w - 2, r.y + r.h - 2],
        ]
        for (const [cx, cy] of spots) {
          if (grid[cy]?.[cx] === TILE.FLOOR) {
            grid[cy][cx] = TILE.COLUMN
          }
        }
      }
    }
  }

  // Detect doors at corridor-to-room thresholds
  const doors: DungeonDoor[] = []
  const doorSet = new Set<string>()
  const hasAdjacentDoor = (x: number, y: number) =>
    doorSet.has(`${x - 1},${y}`) ||
    doorSet.has(`${x + 1},${y}`) ||
    doorSet.has(`${x},${y - 1}`) ||
    doorSet.has(`${x},${y + 1}`)

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (grid[y][x] !== TILE.CORRIDOR) continue
      if (hasAdjacentDoor(x, y)) continue
      const n = grid[y - 1][x]
      const s = grid[y + 1][x]
      const w = grid[y][x - 1]
      const e = grid[y][x + 1]

      const verticalDoor =
        n === TILE.VOID &&
        s === TILE.VOID &&
        ((w === TILE.FLOOR && isWalkable(e)) || (e === TILE.FLOOR && isWalkable(w)))
      const horizontalDoor =
        w === TILE.VOID &&
        e === TILE.VOID &&
        ((n === TILE.FLOOR && isWalkable(s)) || (s === TILE.FLOOR && isWalkable(n)))

      if (verticalDoor || horizontalDoor) {
        const roll = rng()
        const kind: DungeonDoor['kind'] =
          config.secretDoors && roll < 0.14
            ? 'secret'
            : roll < 0.28
              ? 'barred'
              : 'normal'
        doors.push({
          x,
          y,
          orientation: horizontalDoor ? 'h' : 'v',
          kind,
        })
        doorSet.add(`${x},${y}`)
      }
    }
  }

  // Place entrance stairs (up) in room 0 and exit stairs (down) in farthest room
  const stairs: DungeonStair[] = []
  const startRoom = rooms[0]
  if (startRoom) {
    const sx = startRoom.cx
    const sy = Math.min(startRoom.y + startRoom.h - 1, startRoom.cy)
    if (grid[sy]?.[sx] === TILE.FLOOR) {
      stairs.push({ x: sx, y: sy, direction: 'up', orientation: 'v' })
    }
  }

  let farthestRoom = rooms[rooms.length - 1]
  let maxDist = -1
  for (const r of rooms) {
    if (r.id === startRoom?.id) continue
    const d = Math.hypot(r.cx - startRoom.cx, r.cy - startRoom.cy)
    if (d > maxDist) {
      maxDist = d
      farthestRoom = r
    }
  }
  if (farthestRoom && farthestRoom.id !== startRoom?.id) {
    farthestRoom.roleZh = '深渊圣殿'
    farthestRoom.roleEn = 'Inner Sanctum'
    const sx = farthestRoom.cx
    const sy = farthestRoom.cy
    if (grid[sy]?.[sx] !== TILE.WATER && grid[sy]?.[sx] !== TILE.COLUMN) {
      stairs.push({ x: sx, y: sy, direction: 'down', orientation: 'h' })
    }
  }

  // Place decorative tabletop props inside selected rooms
  const props: DungeonProp[] = []
  const occupied = new Set<string>(stairs.map((s) => `${s.x},${s.y}`))
  for (const r of rooms) {
    if (r.id === startRoom?.id) continue
    if (rng() > 0.55) continue
    const px = r.cx
    const py = r.cy
    if (occupied.has(`${px},${py}`) || grid[py]?.[px] !== TILE.FLOOR) continue
    const propKinds: DungeonProp['kind'][] = ['altar', 'chest', 'statue', 'fountain']
    const kind = propKinds[Math.floor(rng() * propKinds.length)]
    props.push({ x: px, y: py, kind })
    occupied.add(`${px},${py}`)
  }

  const pIdx = Math.floor(rng() * TITLE_PREFIXES.length)
  const nIdx = Math.floor(rng() * TITLE_NOUNS.length)

  return {
    seed: config.seed,
    width,
    height,
    titleZh: `${TITLE_PREFIXES[pIdx][0]}${TITLE_NOUNS[nIdx][0]}`,
    titleEn: `${TITLE_PREFIXES[pIdx][1]} ${TITLE_NOUNS[nIdx][1]}`,
    grid,
    rooms,
    doors,
    stairs,
    props,
  }
}

interface ThemePalette {
  paper: string
  floor: string
  corridor: string
  gridLine: string
  ink: string
  hatch: string
  wallHalo: string
  water: string
  waterRipple: string
  accent: string
  labelBg: string
  labelInk: string
}

const THEME_PALETTES: Record<DungeonTheme, ThemePalette> = {
  parchment: {
    paper: '#f3ebdc',
    floor: '#fbf7ee',
    corridor: '#f5efe2',
    gridLine: 'rgba(120, 102, 78, 0.22)',
    ink: '#221c17',
    hatch: 'rgba(72, 58, 44, 0.42)',
    wallHalo: 'rgba(68, 52, 36, 0.14)',
    water: '#b5ced4',
    waterRipple: '#6b95a2',
    accent: '#9a3412',
    labelBg: '#221c17',
    labelInk: '#fbf7ee',
  },
  ink: {
    paper: '#fafaf9',
    floor: '#ffffff',
    corridor: '#f8fafc',
    gridLine: 'rgba(100, 116, 139, 0.2)',
    ink: '#18181b',
    hatch: 'rgba(39, 39, 42, 0.36)',
    wallHalo: 'rgba(24, 24, 27, 0.1)',
    water: '#cbd5e1',
    waterRipple: '#64748b',
    accent: '#4f46e5',
    labelBg: '#18181b',
    labelInk: '#ffffff',
  },
  blueprint: {
    paper: '#141e33',
    floor: '#1c2b4a',
    corridor: '#192642',
    gridLine: 'rgba(148, 163, 184, 0.16)',
    ink: '#e2e8f0',
    hatch: 'rgba(129, 140, 248, 0.35)',
    wallHalo: 'rgba(99, 102, 241, 0.18)',
    water: '#0c4a6e',
    waterRipple: '#38bdf8',
    accent: '#818cf8',
    labelBg: '#4f46e5',
    labelInk: '#ffffff',
  },
  pixel: {
    paper: '#16161e',
    floor: '#323449',
    corridor: '#292b3d',
    gridLine: 'rgba(15, 15, 22, 0.45)',
    ink: '#63688c',
    hatch: 'rgba(99, 102, 241, 0.18)',
    wallHalo: 'rgba(0, 0, 0, 0.4)',
    water: '#1d4ed8',
    waterRipple: '#60a5fa',
    accent: '#818cf8',
    labelBg: '#4f46e5',
    labelInk: '#ffffff',
  },
}

function buildJitteredSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rng: () => number,
  amount: number,
): [number, number][] {
  if (amount <= 0) return [[x1, y1], [x2, y2]]
  const mx = (x1 + x2) / 2 + (rng() - 0.5) * amount
  const my = (y1 + y2) / 2 + (rng() - 0.5) * amount
  return [
    [x1, y1],
    [mx, my],
    [x2, y2],
  ]
}

function hasWalkableNeighbor(grid: TileValue[][], x: number, y: number, radius: number): boolean {
  const h = grid.length
  const w = grid[0].length
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue
      const ny = y + dy
      const nx = x + dx
      if (ny >= 0 && ny < h && nx >= 0 && nx < w && isWalkable(grid[ny][nx])) {
        return true
      }
    }
  }
  return false
}

export function renderDungeonToCanvas(
  canvas: HTMLCanvasElement,
  data: DungeonData,
  config: DungeonConfig,
  lang: 'zh' | 'en' = 'zh',
) {
  const cell = config.theme === 'pixel' ? 16 : 24
  const padX = cell * 2
  const padTop = cell * 2.5
  const padBottom = cell * 2.2
  const totalW = data.width * cell + padX * 2
  const totalH = data.height * cell + padTop + padBottom

  canvas.width = totalW
  canvas.height = totalH
  const ctx = canvas.getContext('2d')!
  const pal = THEME_PALETTES[config.theme]
  const rng = createRng(`${data.seed}|render|${config.theme}`)

  // Paper / Void background
  ctx.fillStyle = pal.paper
  ctx.fillRect(0, 0, totalW, totalH)

  // Subtle decorative border frame (hand-drawn styles)
  if (config.theme !== 'pixel') {
    ctx.strokeStyle = pal.gridLine
    ctx.lineWidth = 1.5
    ctx.strokeRect(14, 14, totalW - 28, totalH - 28)
  }

  const ox = padX
  const oy = padTop

  // 1. Dyson Cross-Hatching around dungeon walls
  if (config.showHatching && config.theme !== 'pixel') {
    ctx.strokeStyle = pal.hatch
    ctx.lineWidth = 1
    ctx.lineCap = 'round'
    const angles = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        if (data.grid[y][x] !== TILE.VOID) continue
        const near1 = hasWalkableNeighbor(data.grid, x, y, 1)
        const near2 = !near1 && hasWalkableNeighbor(data.grid, x, y, 2)
        if (!near1 && !near2) continue
        if (near2 && rng() > 0.55) continue

        const cx = ox + x * cell + cell / 2 + (rng() - 0.5) * 3
        const cy = oy + y * cell + cell / 2 + (rng() - 0.5) * 3
        const angle = angles[Math.floor(rng() * angles.length)] + (rng() - 0.5) * 0.25
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const px = -sin
        const py = cos
        const lines = near1 ? 3 : 2
        const halfLen = cell * (near1 ? 0.38 : 0.26)
        const spacing = cell * 0.2

        for (let k = 0; k < lines; k++) {
          const offset = (k - (lines - 1) / 2) * spacing
          const sx = cx + px * offset - cos * halfLen
          const sy = cy + py * offset - sin * halfLen
          const ex = cx + px * offset + cos * halfLen
          const ey = cy + py * offset + sin * halfLen
          ctx.beginPath()
          ctx.moveTo(sx, sy)
          ctx.lineTo(ex, ey)
          ctx.stroke()
        }
      }
    }
  }

  // 2. Wall Halo (soft drop shadow outside rooms)
  if (config.theme !== 'pixel') {
    ctx.fillStyle = pal.wallHalo
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        if (!isWalkable(data.grid[y][x])) continue
        ctx.fillRect(ox + x * cell - 4, oy + y * cell - 4, cell + 8, cell + 8)
      }
    }
  }

  // 3. Walkable Tiles (Floor, Corridor, Water, Pixel walls)
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      const tile = data.grid[y][x]
      const tx = ox + x * cell
      const ty = oy + y * cell

      if (tile === TILE.VOID) {
        if (config.theme === 'pixel' && hasWalkableNeighbor(data.grid, x, y, 1)) {
          // Crisp pixel-art beveled stone wall
          ctx.fillStyle = '#474b68'
          ctx.fillRect(tx, ty, cell, cell)
          ctx.fillStyle = '#5c6185'
          ctx.fillRect(tx, ty, cell, 3)
          ctx.fillStyle = '#252738'
          ctx.fillRect(tx, ty + cell - 3, cell, 3)
          ctx.fillStyle = '#383b54'
          ctx.fillRect(tx + 2, ty + 4, cell - 4, cell - 8)
        }
        continue
      }

      if (tile === TILE.WATER) {
        ctx.fillStyle = pal.water
        ctx.fillRect(tx, ty, cell, cell)
        ctx.strokeStyle = pal.waterRipple
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(tx + 3, ty + cell * 0.35)
        ctx.lineTo(tx + cell - 4, ty + cell * 0.35)
        ctx.moveTo(tx + 5, ty + cell * 0.7)
        ctx.lineTo(tx + cell - 3, ty + cell * 0.7)
        ctx.stroke()
      } else {
        ctx.fillStyle = tile === TILE.CORRIDOR ? pal.corridor : pal.floor
        ctx.fillRect(tx, ty, cell, cell)

        if (config.theme === 'pixel') {
          // Subtle checkerboard stone variance
          if ((x + y) % 2 === 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
            ctx.fillRect(tx, ty, cell, cell)
          }
          if (rng() < 0.14) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
            ctx.fillRect(tx + Math.floor(rng() * (cell - 4)), ty + Math.floor(rng() * (cell - 4)), 3, 2)
          }
        }
      }

      // Optional floor grid
      if (config.showGrid) {
        ctx.strokeStyle = pal.gridLine
        ctx.lineWidth = 1
        ctx.strokeRect(tx + 0.5, ty + 0.5, cell - 1, cell - 1)
      }

      // Columns
      if (tile === TILE.COLUMN) {
        if (config.theme === 'pixel') {
          ctx.fillStyle = '#6c729b'
          ctx.fillRect(tx + 3, ty + 3, cell - 6, cell - 6)
          ctx.fillStyle = '#9aa1cf'
          ctx.fillRect(tx + 3, ty + 3, cell - 6, 3)
        } else {
          ctx.fillStyle = pal.paper
          ctx.strokeStyle = pal.ink
          ctx.lineWidth = 1.8
          ctx.beginPath()
          ctx.arc(tx + cell / 2, ty + cell / 2, cell * 0.28, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
      }
    }
  }

  // 4. Crisp or Hand-Drawn Ink Wall Outlines
  if (config.theme !== 'pixel') {
    ctx.strokeStyle = pal.ink
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const jitter = config.handDrawn ? 1.4 : 0

    const drawEdge = (x1: number, y1: number, x2: number, y2: number) => {
      const pts = buildJitteredSegment(x1, y1, x2, y2, rng, jitter)
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
      ctx.stroke()
    }

    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        if (!isWalkable(data.grid[y][x])) continue
        const tx = ox + x * cell
        const ty = oy + y * cell
        if (y === 0 || !isWalkable(data.grid[y - 1][x])) drawEdge(tx, ty, tx + cell, ty)
        if (y === data.height - 1 || !isWalkable(data.grid[y + 1][x]))
          drawEdge(tx, ty + cell, tx + cell, ty + cell)
        if (x === 0 || !isWalkable(data.grid[y][x - 1])) drawEdge(tx, ty, tx, ty + cell)
        if (x === data.width - 1 || !isWalkable(data.grid[y][x + 1]))
          drawEdge(tx + cell, ty, tx + cell, ty + cell)
      }
    }
  }

  // 5. Doors
  for (const door of data.doors) {
    const tx = ox + door.x * cell
    const ty = oy + door.y * cell
    ctx.strokeStyle = pal.ink
    ctx.fillStyle = pal.floor
    ctx.lineWidth = 1.6

    if (door.kind === 'secret') {
      ctx.fillStyle = pal.accent
      ctx.font = `bold ${Math.round(cell * 0.55)}px ui-monospace, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('S', tx + cell / 2, ty + cell / 2 + 1)
    } else if (door.kind === 'barred') {
      ctx.beginPath()
      if (door.orientation === 'h') {
        ctx.moveTo(tx + 2, ty + cell / 2)
        ctx.lineTo(tx + cell - 2, ty + cell / 2)
        for (let k = 1; k <= 3; k++) {
          const bx = tx + (cell * k) / 4
          ctx.moveTo(bx, ty + cell / 2 - 3)
          ctx.lineTo(bx, ty + cell / 2 + 3)
        }
      } else {
        ctx.moveTo(tx + cell / 2, ty + 2)
        ctx.lineTo(tx + cell / 2, ty + cell - 2)
        for (let k = 1; k <= 3; k++) {
          const by = ty + (cell * k) / 4
          ctx.moveTo(tx + cell / 2 - 3, by)
          ctx.lineTo(tx + cell / 2 + 3, by)
        }
      }
      ctx.stroke()
    } else {
      const thick = Math.max(4, Math.round(cell * 0.24))
      if (door.orientation === 'h') {
        ctx.fillRect(tx + 3, ty + (cell - thick) / 2, cell - 6, thick)
        ctx.strokeRect(tx + 3, ty + (cell - thick) / 2, cell - 6, thick)
      } else {
        ctx.fillRect(tx + (cell - thick) / 2, ty + 3, thick, cell - 6)
        ctx.strokeRect(tx + (cell - thick) / 2, ty + 3, thick, cell - 6)
      }
    }
  }

  // 6. Stairs with clear Entrance / Exit badges
  for (const st of data.stairs) {
    const tx = ox + st.x * cell
    const ty = oy + st.y * cell
    ctx.strokeStyle = pal.ink
    ctx.lineWidth = 1.4
    const steps = 4
    for (let i = 0; i < steps; i++) {
      const ratio = (i + 1) / (steps + 1)
      const shrink = st.direction === 'down' ? i * 1.6 : (steps - 1 - i) * 1.6
      ctx.beginPath()
      ctx.moveTo(tx + 3 + shrink, ty + cell * ratio)
      ctx.lineTo(tx + cell - 3 - shrink, ty + cell * ratio)
      ctx.stroke()
    }

    // Crisp Entrance / Exit badge pill
    const isEntry = st.direction === 'up'
    const tagText = isEntry ? (lang === 'zh' ? '▲ 入口' : '▲ IN') : (lang === 'zh' ? '▼ 下层' : '▼ OUT')
    const bx = tx + cell / 2
    const by = ty + cell + 9
    ctx.font = 'bold 9px ui-sans-serif, system-ui, sans-serif'
    const tw = ctx.measureText(tagText).width + 8
    ctx.fillStyle = isEntry ? '#059669' : pal.accent
    ctx.beginPath()
    ctx.roundRect(bx - tw / 2, by - 7, tw, 13, 3)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(tagText, bx, by)
  }

  // 7. Props
  for (const prop of data.props) {
    const cx = ox + prop.x * cell + cell / 2
    const cy = oy + prop.y * cell + cell / 2
    ctx.strokeStyle = pal.accent
    ctx.fillStyle = pal.floor
    ctx.lineWidth = 1.5
    if (prop.kind === 'chest') {
      const w = cell * 0.56
      const h = cell * 0.4
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h)
      ctx.strokeRect(cx - w / 2, cy - h / 2, w, h)
      ctx.beginPath()
      ctx.moveTo(cx - w / 2, cy)
      ctx.lineTo(cx + w / 2, cy)
      ctx.stroke()
    } else if (prop.kind === 'altar') {
      const r = cell * 0.3
      ctx.beginPath()
      ctx.moveTo(cx, cy - r)
      ctx.lineTo(cx + r, cy)
      ctx.lineTo(cx, cy + r)
      ctx.lineTo(cx - r, cy)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    } else if (prop.kind === 'fountain') {
      ctx.beginPath()
      ctx.arc(cx, cy, cell * 0.32, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy, cell * 0.14, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(cx, cy, cell * 0.24, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(cx - 3, cy - 3)
      ctx.lineTo(cx + 3, cy + 3)
      ctx.moveTo(cx + 3, cy - 3)
      ctx.lineTo(cx - 3, cy + 3)
      ctx.stroke()
    }
  }

  // 8. Room Numbers, Title & Compass
  if (config.showLabels) {
    for (const r of roomsWithValidLabelPos(data)) {
      const lx = ox + r.x * cell + cell * 0.55
      const ly = oy + r.y * cell + cell * 0.55
      const radius = Math.max(7, cell * 0.33)
      ctx.fillStyle = pal.labelBg
      ctx.beginPath()
      ctx.arc(lx, ly, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = pal.labelInk
      ctx.font = `bold ${Math.round(radius * 1.15)}px ui-monospace, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(r.id), lx, ly + 0.5)
    }

    // Map Title
    ctx.fillStyle = pal.ink
    ctx.font = `bold ${config.theme === 'pixel' ? 14 : 18}px Georgia, "Songti SC", serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(lang === 'zh' ? data.titleZh : data.titleEn, ox, oy * 0.52)

    ctx.fillStyle = pal.hatch
    ctx.font = '11px ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(
      `SEED ${data.seed} · ${data.width}×${data.height}`,
      totalW - ox,
      oy * 0.52,
    )

    // Minimalist Compass Rose (bottom right)
    const compX = totalW - ox - 16
    const compY = totalH - padBottom * 0.5
    ctx.strokeStyle = pal.ink
    ctx.fillStyle = pal.ink
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(compX, compY - 12)
    ctx.lineTo(compX, compY + 10)
    ctx.moveTo(compX - 8, compY)
    ctx.lineTo(compX + 8, compY)
    ctx.stroke()
    ctx.font = 'bold 9px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText('N', compX, compY - 17)
  }
}

function roomsWithValidLabelPos(data: DungeonData): DungeonRoom[] {
  return data.rooms.filter((r) => r.w >= 3 && r.h >= 3)
}

/**
 * Generate a clean, lossless standalone SVG matching the current dungeon & theme.
 */
export function renderDungeonToSvg(
  data: DungeonData,
  config: DungeonConfig,
  lang: 'zh' | 'en' = 'zh',
): string {
  const cell = 24
  const padX = cell * 2
  const padTop = cell * 2.5
  const padBottom = cell * 2.2
  const totalW = data.width * cell + padX * 2
  const totalH = data.height * cell + padTop + padBottom
  const pal = THEME_PALETTES[config.theme]
  const rng = createRng(`${data.seed}|svg|${config.theme}`)
  const ox = padX
  const oy = padTop
  const parts: string[] = []

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">`,
  )
  parts.push(`<rect width="${totalW}" height="${totalH}" fill="${pal.paper}" />`)

  // Hatching
  if (config.showHatching) {
    const angles = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]
    const hatchPaths: string[] = []
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        if (data.grid[y][x] !== TILE.VOID) continue
        const near1 = hasWalkableNeighbor(data.grid, x, y, 1)
        const near2 = !near1 && hasWalkableNeighbor(data.grid, x, y, 2)
        if (!near1 && !near2) continue
        if (near2 && rng() > 0.55) continue
        const cx = ox + x * cell + cell / 2
        const cy = oy + y * cell + cell / 2
        const angle = angles[Math.floor(rng() * angles.length)]
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const px = -sin
        const py = cos
        const lines = near1 ? 3 : 2
        const halfLen = cell * (near1 ? 0.36 : 0.24)
        for (let k = 0; k < lines; k++) {
          const offset = (k - (lines - 1) / 2) * (cell * 0.2)
          const sx = (cx + px * offset - cos * halfLen).toFixed(1)
          const sy = (cy + py * offset - sin * halfLen).toFixed(1)
          const ex = (cx + px * offset + cos * halfLen).toFixed(1)
          const ey = (cy + py * offset + sin * halfLen).toFixed(1)
          hatchPaths.push(`M${sx},${sy}L${ex},${ey}`)
        }
      }
    }
    if (hatchPaths.length) {
      parts.push(
        `<path d="${hatchPaths.join('')}" stroke="${pal.hatch}" stroke-width="1" stroke-linecap="round" fill="none" />`,
      )
    }
  }

  // Floors & Water
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      const tile = data.grid[y][x]
      if (!isWalkable(tile)) continue
      const tx = ox + x * cell
      const ty = oy + y * cell
      const fill =
        tile === TILE.WATER ? pal.water : tile === TILE.CORRIDOR ? pal.corridor : pal.floor
      const strokeAttr = config.showGrid ? ` stroke="${pal.gridLine}" stroke-width="0.8"` : ''
      parts.push(`<rect x="${tx}" y="${ty}" width="${cell}" height="${cell}" fill="${fill}"${strokeAttr} />`)
      if (tile === TILE.COLUMN) {
        parts.push(
          `<circle cx="${tx + cell / 2}" cy="${ty + cell / 2}" r="${(cell * 0.28).toFixed(1)}" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="1.8" />`,
        )
      }
    }
  }

  // Wall edges
  const wallPaths: string[] = []
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      if (!isWalkable(data.grid[y][x])) continue
      const tx = ox + x * cell
      const ty = oy + y * cell
      if (y === 0 || !isWalkable(data.grid[y - 1][x])) wallPaths.push(`M${tx},${ty}L${tx + cell},${ty}`)
      if (y === data.height - 1 || !isWalkable(data.grid[y + 1][x]))
        wallPaths.push(`M${tx},${ty + cell}L${tx + cell},${ty + cell}`)
      if (x === 0 || !isWalkable(data.grid[y][x - 1])) wallPaths.push(`M${tx},${ty}L${tx},${ty + cell}`)
      if (x === data.width - 1 || !isWalkable(data.grid[y][x + 1]))
        wallPaths.push(`M${tx + cell},${ty}L${tx + cell},${ty + cell}`)
    }
  }
  parts.push(
    `<path d="${wallPaths.join('')}" stroke="${pal.ink}" stroke-width="2.4" stroke-linecap="round" fill="none" />`,
  )

  // Doors
  for (const door of data.doors) {
    const tx = ox + door.x * cell
    const ty = oy + door.y * cell
    if (door.kind === 'secret') {
      parts.push(
        `<text x="${tx + cell / 2}" y="${ty + cell / 2 + 4}" text-anchor="middle" font-family="monospace" font-size="13" font-weight="bold" fill="${pal.accent}">S</text>`,
      )
    } else {
      const thick = 6
      if (door.orientation === 'h') {
        parts.push(
          `<rect x="${tx + 3}" y="${ty + (cell - thick) / 2}" width="${cell - 6}" height="${thick}" fill="${pal.floor}" stroke="${pal.ink}" stroke-width="1.5" />`,
        )
      } else {
        parts.push(
          `<rect x="${tx + (cell - thick) / 2}" y="${ty + 3}" width="${thick}" height="${cell - 6}" fill="${pal.floor}" stroke="${pal.ink}" stroke-width="1.5" />`,
        )
      }
    }
  }

  // Labels & Title
  if (config.showLabels) {
    for (const r of roomsWithValidLabelPos(data)) {
      const lx = ox + r.x * cell + cell * 0.55
      const ly = oy + r.y * cell + cell * 0.55
      parts.push(`<circle cx="${lx}" cy="${ly}" r="8" fill="${pal.labelBg}" />`)
      parts.push(
        `<text x="${lx}" y="${ly + 3.5}" text-anchor="middle" font-family="monospace" font-size="9" font-weight="bold" fill="${pal.labelInk}">${r.id}</text>`,
      )
    }
    const title = lang === 'zh' ? data.titleZh : data.titleEn
    parts.push(
      `<text x="${ox}" y="${(oy * 0.55).toFixed(1)}" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="${pal.ink}">${title}</text>`,
    )
  }

  parts.push('</svg>')
  return parts.join('\n')
}

export function exportDungeonJson(data: DungeonData): string {
  return JSON.stringify(
    {
      seed: data.seed,
      title: { zh: data.titleZh, en: data.titleEn },
      width: data.width,
      height: data.height,
      tileLegend: {
        0: 'void',
        1: 'floor',
        2: 'corridor',
        3: 'water',
        4: 'column',
      },
      rooms: data.rooms,
      doors: data.doors,
      stairs: data.stairs,
      props: data.props,
      grid: data.grid,
    },
    null,
    2,
  )
}
