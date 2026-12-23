/**
 * Pure TypeScript procedural fantasy map generators covering the full
 * Watabou-style tabletop suite:
 * - Cave / Glade (cellular automata cavern with underground lake & crystals)
 * - Dwelling / Manor (architectural room floorplan with furniture & windows)
 * - Village (winding dirt roads, river & bridge, cottages, crop fields & trees)
 * - City (walled medieval town with bastions, gates, radial roads & wards)
 * - Realm (overworld continent with coastlines, mountains, forests, rivers & trade routes)
 *
 * Each generator produces deterministic seeded data, renders to Canvas 2D
 * across 4 themes (parchment / ink / blueprint / pixel), and exports
 * standalone SVG + engine-ready JSON.
 */

import type { DungeonSize, DungeonTheme } from './dungeonGenerator.ts'

export type FantasyMapKind = 'dungeon' | 'cave' | 'dwelling' | 'village' | 'city' | 'realm'

export interface FantasyMapOptions {
  seed: string
  size: DungeonSize
  theme: DungeonTheme
  water: boolean
  showGrid: boolean
  showHatching: boolean
  handDrawn: boolean
  showLabels: boolean
}

export interface GeneratedMapResult {
  kind: Exclude<FantasyMapKind, 'dungeon'>
  seed: string
  titleZh: string
  titleEn: string
  width: number
  height: number
  summaryZh: string
  summaryEn: string
  svg: string
  json: Record<string, unknown>
  draw: (canvas: HTMLCanvasElement) => void
}

interface MapPalette {
  paper: string
  ground: string
  groundAlt: string
  water: string
  waterStroke: string
  road: string
  wall: string
  roof: string
  roofShadow: string
  ink: string
  hatch: string
  accent: string
  tree: string
  grid: string
  labelBg: string
  labelInk: string
}

const PALETTES: Record<DungeonTheme, MapPalette> = {
  parchment: {
    paper: '#f3ebdc',
    ground: '#fbf7ee',
    groundAlt: '#eae0cc',
    water: '#b5ced4',
    waterStroke: '#6b95a2',
    road: '#e4d5ba',
    wall: '#3d352e',
    roof: '#c7a482',
    roofShadow: 'rgba(60, 44, 30, 0.22)',
    ink: '#221c17',
    hatch: 'rgba(72, 58, 44, 0.42)',
    accent: '#9a3412',
    tree: '#8fa37e',
    grid: 'rgba(120, 102, 78, 0.2)',
    labelBg: '#221c17',
    labelInk: '#fbf7ee',
  },
  ink: {
    paper: '#fafaf9',
    ground: '#ffffff',
    groundAlt: '#f1f5f9',
    water: '#cbd5e1',
    waterStroke: '#64748b',
    road: '#e2e8f0',
    wall: '#27272a',
    roof: '#d4d4d8',
    roofShadow: 'rgba(24, 24, 27, 0.16)',
    ink: '#18181b',
    hatch: 'rgba(39, 39, 42, 0.36)',
    accent: '#4f46e5',
    tree: '#a1a1aa',
    grid: 'rgba(100, 116, 139, 0.18)',
    labelBg: '#18181b',
    labelInk: '#ffffff',
  },
  blueprint: {
    paper: '#141e33',
    ground: '#1c2b4a',
    groundAlt: '#18243f',
    water: '#0c4a6e',
    waterStroke: '#38bdf8',
    road: '#24365c',
    wall: '#475569',
    roof: '#334873',
    roofShadow: 'rgba(8, 13, 25, 0.45)',
    ink: '#e2e8f0',
    hatch: 'rgba(129, 140, 248, 0.35)',
    accent: '#818cf8',
    tree: '#2f4b5e',
    grid: 'rgba(148, 163, 184, 0.14)',
    labelBg: '#4f46e5',
    labelInk: '#ffffff',
  },
  pixel: {
    paper: '#171923',
    ground: '#2d3348',
    groundAlt: '#24293b',
    water: '#1d4ed8',
    waterStroke: '#60a5fa',
    road: '#5c5346',
    wall: '#52587a',
    roof: '#7c4d3b',
    roofShadow: 'rgba(0, 0, 0, 0.4)',
    ink: '#cbd5e1',
    hatch: 'rgba(99, 102, 241, 0.25)',
    accent: '#818cf8',
    tree: '#2f6f4e',
    grid: 'rgba(15, 15, 22, 0.38)',
    labelBg: '#4f46e5',
    labelInk: '#ffffff',
  },
}

function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function createRng(seed: string): () => number {
  let a = hashSeed(seed) || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min)
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(randRange(rng, min, max + 1))
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]
}

function canvasDims(size: DungeonSize): { w: number; h: number } {
  if (size === 'small') return { w: 720, h: 520 }
  if (size === 'large') return { w: 1120, h: 780 }
  return { w: 920, h: 640 }
}

function drawFrameAndTitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: MapPalette,
  title: string,
  seed: string,
  showLabels: boolean,
  isPixel: boolean,
) {
  if (!isPixel) {
    ctx.strokeStyle = pal.grid
    ctx.lineWidth = 1.5
    ctx.strokeRect(14, 14, w - 28, h - 28)
  }
  if (!showLabels) return

  ctx.fillStyle = pal.ink
  ctx.font = `bold ${isPixel ? 15 : 19}px Georgia, "Songti SC", serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(title, 28, 34)

  ctx.fillStyle = pal.hatch
  ctx.font = '11px ui-monospace, monospace'
  ctx.textAlign = 'right'
  ctx.fillText(`SEED ${seed}`, w - 28, 34)

  // Compass rose bottom right
  const cx = w - 38
  const cy = h - 38
  ctx.strokeStyle = pal.ink
  ctx.fillStyle = pal.ink
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(cx, cy - 13)
  ctx.lineTo(cx, cy + 11)
  ctx.moveTo(cx - 9, cy)
  ctx.lineTo(cx + 9, cy)
  ctx.stroke()
  ctx.font = 'bold 9px ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.fillText('N', cx, cy - 19)
}

function drawCanvasToSvgWrapper(
  w: number,
  h: number,
  pal: MapPalette,
  innerSvg: string,
  title: string,
  showLabels: boolean,
): string {
  const titleMarkup = showLabels
    ? `<text x="28" y="36" font-family="Georgia, serif" font-size="19" font-weight="bold" fill="${pal.ink}">${title}</text>`
    : ''
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `<rect width="${w}" height="${h}" fill="${pal.paper}" />`,
    innerSvg,
    titleMarkup,
    `</svg>`,
  ].join('\n')
}

/* ============================================================================
 * 1. CAVE / GLADE GENERATOR (Cellular Automata Cavern)
 * ========================================================================== */
function buildCave(opts: FantasyMapOptions, lang: 'zh' | 'en'): GeneratedMapResult {
  const rng = createRng(`${opts.seed}|cave|${opts.size}`)
  const pal = PALETTES[opts.theme]
  const gw = opts.size === 'small' ? 36 : opts.size === 'large' ? 56 : 46
  const gh = opts.size === 'small' ? 26 : opts.size === 'large' ? 40 : 32
  const cell = opts.theme === 'pixel' ? 16 : 20
  const pad = 48
  const width = gw * cell + pad * 2
  const height = gh * cell + pad * 2

  // 0 = rock, 1 = cave floor, 2 = water
  let grid: number[][] = Array.from({ length: gh }, (_, y) =>
    Array.from({ length: gw }, (_, x) => {
      const nx = (x - gw / 2) / (gw * 0.44)
      const ny = (y - gh / 2) / (gh * 0.44)
      const radial = nx * nx + ny * ny
      if (x <= 1 || y <= 1 || x >= gw - 2 || y >= gh - 2) return 0
      return rng() < 0.56 - radial * 0.25 ? 1 : 0
    }),
  )

  // Cellular automata smoothing (4 passes)
  for (let step = 0; step < 4; step++) {
    const next = grid.map((row) => [...row])
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        let floors = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (grid[y + dy][x + dx] === 1) floors++
          }
        }
        next[y][x] = floors >= 5 ? 1 : 0
      }
    }
    grid = next
  }

  // Keep largest connected cavern component
  const visited = Array.from({ length: gh }, () => new Uint8Array(gw))
  let bestComp: [number, number][] = []
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      if (grid[y][x] !== 1 || visited[y][x]) continue
      const comp: [number, number][] = []
      const q: [number, number][] = [[x, y]]
      visited[y][x] = 1
      while (q.length) {
        const [cx, cy] = q.pop()!
        comp.push([cx, cy])
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = cx + dx
          const ny = cy + dy
          if (nx > 0 && ny > 0 && nx < gw - 1 && ny < gh - 1 && grid[ny][nx] === 1 && !visited[ny][nx]) {
            visited[ny][nx] = 1
            q.push([nx, ny])
          }
        }
      }
      if (comp.length > bestComp.length) bestComp = comp
    }
  }
  const keepSet = new Set(bestComp.map(([x, y]) => `${x},${y}`))
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (grid[y][x] === 1 && !keepSet.has(`${x},${y}`)) grid[y][x] = 0
    }
  }

  // Subterranean water pool
  if (opts.water && bestComp.length > 40) {
    const [wx, wy] = bestComp[Math.floor(bestComp.length * 0.55)]
    const radius = opts.size === 'small' ? 3 : 4.5
    for (const [x, y] of bestComp) {
      if (Math.hypot(x - wx, y - wy) <= radius && grid[y][x] === 1) {
        grid[y][x] = 2
      }
    }
  }

  // Carve cave entrance mouth (south-most cell to bottom edge) & locate deep exit
  let entrance: [number, number] | null = null
  let exit: [number, number] | null = null
  if (bestComp.length) {
    let southCell = bestComp[0]
    for (const c of bestComp) {
      if (c[1] > southCell[1]) southCell = c
    }
    for (let yy = southCell[1]; yy < gh; yy++) {
      grid[yy][southCell[0]] = 1
      if (southCell[0] + 1 < gw - 1) grid[yy][southCell[0] + 1] = 1
    }
    entrance = [southCell[0], gh - 1]

    let bestD = -1
    for (const c of bestComp) {
      if (grid[c[1]][c[0]] !== 1) continue
      const d = Math.hypot(c[0] - entrance[0], c[1] - entrance[1])
      if (d > bestD) {
        bestD = d
        exit = [c[0], c[1]]
      }
    }
  }

  // Features: stalagmites, crystals, campfire
  const rocks: { x: number; y: number; r: number }[] = []
  const crystals: { x: number; y: number }[] = []
  const camp = bestComp.length ? bestComp[Math.floor(bestComp.length * 0.25)] : null
  for (const [x, y] of bestComp) {
    if (grid[y][x] !== 1) continue
    if (camp && Math.hypot(x - camp[0], y - camp[1]) < 3) continue
    if (entrance && Math.hypot(x - entrance[0], y - entrance[1]) < 3) continue
    if (exit && Math.hypot(x - exit[0], y - exit[1]) < 2.5) continue
    const roll = rng()
    if (roll < 0.03) rocks.push({ x, y, r: randRange(rng, 0.22, 0.36) })
    else if (roll < 0.045) crystals.push({ x, y })
  }

  const titleZh = `${pick(rng, ['回声', '幽绿', '晶簇', '雾隐', '暗流', '苔藓'])}${pick(rng, ['溶洞', '裂隙', '秘穴', '林间空地'])}`
  const titleEn = `${pick(rng, ['Echoing', 'Mossy', 'Crystal', 'Misty', 'Sunken'])} ${pick(rng, ['Cavern', 'Grotto', 'Hollow', 'Glade'])}`

  const svgParts: string[] = []
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (grid[y][x] === 0) continue
      const fill = grid[y][x] === 2 ? pal.water : pal.ground
      svgParts.push(
        `<rect x="${pad + x * cell}" y="${pad + y * cell}" width="${cell}" height="${cell}" fill="${fill}" />`,
      )
    }
  }

  const draw = (canvas: HTMLCanvasElement) => {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const rrng = createRng(`${opts.seed}|cave-render`)
    ctx.fillStyle = pal.paper
    ctx.fillRect(0, 0, width, height)

    // Hatching around cave walls
    if (opts.showHatching && opts.theme !== 'pixel') {
      ctx.strokeStyle = pal.hatch
      ctx.lineWidth = 1
      const angles = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]
      for (let y = 1; y < gh - 1; y++) {
        for (let x = 1; x < gw - 1; x++) {
          if (grid[y][x] !== 0) continue
          let near = false
          for (let dy = -2; dy <= 2 && !near; dy++) {
            for (let dx = -2; dx <= 2 && !near; dx++) {
              if (grid[y + dy]?.[x + dx] > 0) near = true
            }
          }
          if (!near || rrng() > 0.72) continue
          const cx = pad + x * cell + cell / 2
          const cy = pad + y * cell + cell / 2
          const a = pick(rrng, angles)
          const cos = Math.cos(a)
          const sin = Math.sin(a)
          for (let k = -1; k <= 1; k++) {
            const ox = -sin * k * 4
            const oy = cos * k * 4
            ctx.beginPath()
            ctx.moveTo(cx + ox - cos * 6, cy + oy - sin * 6)
            ctx.lineTo(cx + ox + cos * 6, cy + oy + sin * 6)
            ctx.stroke()
          }
        }
      }
    }

    // Floor & Water
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const t = grid[y][x]
        const tx = pad + x * cell
        const ty = pad + y * cell
        if (t === 0) continue
        ctx.fillStyle = t === 2 ? pal.water : pal.ground
        ctx.fillRect(tx, ty, cell, cell)
        if (t === 2) {
          ctx.strokeStyle = pal.waterStroke
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(tx + 3, ty + cell * 0.45)
          ctx.lineTo(tx + cell - 3, ty + cell * 0.45)
          ctx.stroke()
        }
        if (opts.showGrid) {
          ctx.strokeStyle = pal.grid
          ctx.lineWidth = 0.8
          ctx.strokeRect(tx + 0.5, ty + 0.5, cell - 1, cell - 1)
        }
      }
    }

    // Organic wall outline
    ctx.strokeStyle = pal.ink
    ctx.lineWidth = opts.theme === 'pixel' ? 2 : 2.6
    ctx.lineCap = 'round'
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (grid[y][x] === 0) continue
        const tx = pad + x * cell
        const ty = pad + y * cell
        const j = opts.handDrawn && opts.theme !== 'pixel' ? () => (rrng() - 0.5) * 2.2 : () => 0
        const edge = (x1: number, y1: number, x2: number, y2: number) => {
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.lineTo((x1 + x2) / 2 + j(), (y1 + y2) / 2 + j())
          ctx.lineTo(x2, y2)
          ctx.stroke()
        }
        if ((grid[y - 1]?.[x] ?? 0) === 0) edge(tx, ty, tx + cell, ty)
        if ((grid[y + 1]?.[x] ?? 0) === 0) edge(tx, ty + cell, tx + cell, ty + cell)
        if ((grid[y]?.[x - 1] ?? 0) === 0) edge(tx, ty, tx, ty + cell)
        if ((grid[y]?.[x + 1] ?? 0) === 0) edge(tx + cell, ty, tx + cell, ty + cell)
      }
    }

    // Stalagmites / Boulders
    for (const r of rocks) {
      const cx = pad + r.x * cell + cell / 2
      const cy = pad + r.y * cell + cell / 2
      ctx.fillStyle = pal.groundAlt
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(cx, cy, cell * r.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    // Crystal clusters
    for (const c of crystals) {
      const cx = pad + c.x * cell + cell / 2
      const cy = pad + c.y * cell + cell / 2
      ctx.strokeStyle = pal.accent
      ctx.fillStyle = pal.ground
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(cx, cy - 6)
      ctx.lineTo(cx + 5, cy)
      ctx.lineTo(cx, cy + 6)
      ctx.lineTo(cx - 5, cy)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }

    // Campfire marker
    if (camp) {
      const cx = pad + camp[0] * cell + cell / 2
      const cy = pad + camp[1] * cell + cell / 2
      ctx.strokeStyle = pal.accent
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(cx, cy, cell * 0.34, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = pal.accent
      ctx.beginPath()
      ctx.arc(cx, cy, cell * 0.14, 0, Math.PI * 2)
      ctx.fill()
    }

    // Cave Entrance & Deep Exit markers
    const drawBadge = (gx: number, gy: number, label: string, bg: string, yOffset = 0) => {
      const bx = pad + gx * cell + cell / 2
      const by = pad + gy * cell + cell / 2 + yOffset
      ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif'
      const tw = ctx.measureText(label).width + 10
      ctx.fillStyle = bg
      ctx.beginPath()
      ctx.roundRect(bx - tw / 2, by - 8, tw, 16, 4)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, bx, by)
    }
    if (entrance) {
      drawBadge(entrance[0] + 0.5, entrance[1], lang === 'zh' ? '▲ 洞口入口' : '▲ ENTRANCE', '#059669', 10)
    }
    if (exit) {
      drawBadge(exit[0], exit[1], lang === 'zh' ? '▼ 深处出口' : '▼ EXIT', pal.accent, 0)
    }

    drawFrameAndTitle(
      ctx,
      width,
      height,
      pal,
      lang === 'zh' ? titleZh : titleEn,
      opts.seed,
      opts.showLabels,
      opts.theme === 'pixel',
    )
  }

  return {
    kind: 'cave',
    seed: opts.seed,
    titleZh,
    titleEn,
    width,
    height,
    summaryZh: `${bestComp.length} 格洞窟 · 含洞口/出口 · ${crystals.length} 晶簇`,
    summaryEn: `${bestComp.length} cavern tiles · Entrance & Exit · ${crystals.length} crystals`,
    svg: drawCanvasToSvgWrapper(width, height, pal, svgParts.join('\n'), lang === 'zh' ? titleZh : titleEn, opts.showLabels),
    json: { kind: 'cave', seed: opts.seed, width: gw, height: gh, entrance, exit, grid, rocks, crystals, camp },
    draw,
  }
}

/* ============================================================================
 * 2. DWELLING / MANOR FLOORPLAN GENERATOR
 * ========================================================================== */
interface DwellingRoom {
  id: number
  x: number
  y: number
  w: number
  h: number
  roleZh: string
  roleEn: string
}

function buildDwelling(opts: FantasyMapOptions, lang: 'zh' | 'en'): GeneratedMapResult {
  const rng = createRng(`${opts.seed}|dwelling|${opts.size}`)
  const pal = PALETTES[opts.theme]
  const gw = opts.size === 'small' ? 16 : opts.size === 'large' ? 26 : 20
  const gh = opts.size === 'small' ? 12 : opts.size === 'large' ? 18 : 14
  const cell = opts.theme === 'pixel' ? 24 : 32
  const pad = 64
  const width = gw * cell + pad * 2
  const height = gh * cell + pad * 2

  // BSP split of the manor footprint into architectural rooms
  const leaves: { x: number; y: number; w: number; h: number }[] = [{ x: 0, y: 0, w: gw, h: gh }]
  const maxRooms = opts.size === 'small' ? 5 : opts.size === 'large' ? 10 : 7
  for (let i = 0; i < 24 && leaves.length < maxRooms; i++) {
    leaves.sort((a, b) => b.w * b.h - a.w * a.h)
    const target = leaves.shift()!
    const splitH = target.h > target.w ? true : target.w > target.h ? false : rng() > 0.5
    if (splitH && target.h >= 6) {
      const cut = randInt(rng, 3, target.h - 3)
      leaves.push(
        { x: target.x, y: target.y, w: target.w, h: cut },
        { x: target.x, y: target.y + cut, w: target.w, h: target.h - cut },
      )
    } else if (!splitH && target.w >= 6) {
      const cut = randInt(rng, 3, target.w - 3)
      leaves.push(
        { x: target.x, y: target.y, w: cut, h: target.h },
        { x: target.x + cut, y: target.y, w: target.w - cut, h: target.h },
      )
    } else {
      leaves.push(target)
      break
    }
  }

  const rolePool: [string, string][] = [
    ['主厅', 'Great Hall'],
    ['卧室', 'Bedroom'],
    ['书房', 'Study'],
    ['厨房', 'Kitchen'],
    ['储藏室', 'Pantry'],
    ['餐厅', 'Dining'],
    ['中庭', 'Parlor'],
    ['秘室', 'Vault'],
    ['客房', 'Guest Room'],
    ['工坊', 'Workshop'],
  ]
  const rooms: DwellingRoom[] = leaves.map((r, idx) => {
    const role = rolePool[idx % rolePool.length]
    return { id: idx + 1, ...r, roleZh: role[0], roleEn: role[1] }
  })

  // Find shared walls to place interior doors
  const doors: { x1: number; y1: number; x2: number; y2: number }[] = []
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i]
      const b = rooms[j]
      if (a.x + a.w === b.x || b.x + b.w === a.x) {
        const wallX = a.x + a.w === b.x ? b.x : a.x
        const yMin = Math.max(a.y, b.y)
        const yMax = Math.min(a.y + a.h, b.y + b.h)
        if (yMax - yMin >= 2) {
          const mid = (yMin + yMax) / 2
          doors.push({ x1: wallX, y1: mid - 0.4, x2: wallX, y2: mid + 0.4 })
        }
      } else if (a.y + a.h === b.y || b.y + b.h === a.y) {
        const wallY = a.y + a.h === b.y ? b.y : a.y
        const xMin = Math.max(a.x, b.x)
        const xMax = Math.min(a.x + a.w, b.x + b.w)
        if (xMax - xMin >= 2) {
          const mid = (xMin + xMax) / 2
          doors.push({ x1: mid - 0.4, y1: wallY, x2: mid + 0.4, y2: wallY })
        }
      }
    }
  }

  const titleZh = `${pick(rng, ['橡木', '石砌', '风铃', '旧港', '领主', '炼金'])}${pick(rng, ['宅邸', '酒馆', '别院', '庄园'])}`
  const titleEn = `${pick(rng, ['Oakwood', 'Stonebrook', 'Old', 'Harbor', 'Lord\'s'])} ${pick(rng, ['Manor', 'Tavern', 'Dwelling', 'House'])}`

  const svgParts: string[] = []
  svgParts.push(`<rect x="${pad}" y="${pad}" width="${gw * cell}" height="${gh * cell}" fill="${pal.ground}" stroke="${pal.ink}" stroke-width="4" />`)
  for (const r of rooms) {
    svgParts.push(
      `<rect x="${pad + r.x * cell}" y="${pad + r.y * cell}" width="${r.w * cell}" height="${r.h * cell}" fill="none" stroke="${pal.ink}" stroke-width="2.5" />`,
    )
  }

  const draw = (canvas: HTMLCanvasElement) => {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = pal.paper
    ctx.fillRect(0, 0, width, height)

    // Exterior garden trees
    const trng = createRng(`${opts.seed}|dwelling-trees`)
    for (let i = 0; i < 8; i++) {
      const side = i % 4
      const tx =
        side === 0 ? randRange(trng, 20, pad - 18)
          : side === 1 ? randRange(trng, width - pad + 18, width - 20)
            : randRange(trng, pad, width - pad)
      const ty =
        side === 2 ? randRange(trng, 44, pad - 14)
          : side === 3 ? randRange(trng, height - pad + 14, height - 20)
            : randRange(trng, pad, height - pad)
      const rad = randRange(trng, 10, 16)
      ctx.fillStyle = pal.tree
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.arc(tx, ty, rad, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    // Exterior shadow + floor
    ctx.fillStyle = pal.roofShadow
    ctx.fillRect(pad + 8, pad + 8, gw * cell, gh * cell)
    ctx.fillStyle = pal.ground
    ctx.fillRect(pad, pad, gw * cell, gh * cell)

    // Floor wood planks / grid
    if (opts.showGrid) {
      ctx.strokeStyle = pal.grid
      ctx.lineWidth = 1
      for (let x = 0; x <= gw; x++) {
        ctx.beginPath()
        ctx.moveTo(pad + x * cell, pad)
        ctx.lineTo(pad + x * cell, pad + gh * cell)
        ctx.stroke()
      }
      for (let y = 0; y <= gh; y++) {
        ctx.beginPath()
        ctx.moveTo(pad, pad + y * cell)
        ctx.lineTo(pad + gw * cell, pad + y * cell)
        ctx.stroke()
      }
    }

    // Room furniture & labels
    for (const r of rooms) {
      const rx = pad + r.x * cell
      const ry = pad + r.y * cell
      const rw = r.w * cell
      const rh = r.h * cell

      // Furniture sketch in center
      ctx.strokeStyle = pal.accent
      ctx.fillStyle = pal.groundAlt
      ctx.lineWidth = 1.4
      if (r.id === 1) {
        // Great hall dining table + rug
        ctx.fillRect(rx + rw * 0.28, ry + rh * 0.34, rw * 0.44, rh * 0.32)
        ctx.strokeRect(rx + rw * 0.28, ry + rh * 0.34, rw * 0.44, rh * 0.32)
      } else if (r.roleEn === 'Bedroom' || r.roleEn === 'Guest Room') {
        const bw = Math.min(cell * 1.4, rw * 0.45)
        const bh = Math.min(cell * 1.1, rh * 0.42)
        ctx.fillRect(rx + 10, ry + 10, bw, bh)
        ctx.strokeRect(rx + 10, ry + 10, bw, bh)
        ctx.strokeRect(rx + 12, ry + 12, bw * 0.3, bh - 4)
      } else {
        const tw = Math.min(cell * 1.1, rw * 0.35)
        const th = Math.min(cell * 0.75, rh * 0.3)
        ctx.fillRect(rx + (rw - tw) / 2, ry + (rh - th) / 2, tw, th)
        ctx.strokeRect(rx + (rw - tw) / 2, ry + (rh - th) / 2, tw, th)
      }

      // Room walls
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 3
      ctx.strokeRect(rx, ry, rw, rh)

      if (opts.showLabels) {
        ctx.fillStyle = pal.hatch
        ctx.font = '10px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        ctx.fillText(lang === 'zh' ? r.roleZh : r.roleEn, rx + rw / 2, ry + rh - 6)
      }
    }

    // Thick outer masonry wall
    ctx.strokeStyle = pal.ink
    ctx.lineWidth = 5
    ctx.strokeRect(pad, pad, gw * cell, gh * cell)

    // Main front entrance door (bottom center)
    const entryX = pad + (gw * cell) / 2
    const entryY = pad + gh * cell
    ctx.fillStyle = pal.ground
    ctx.fillRect(entryX - 16, entryY - 4, 32, 8)
    ctx.strokeStyle = pal.accent
    ctx.lineWidth = 2
    ctx.strokeRect(entryX - 16, entryY - 3, 32, 6)

    // Interior doors
    for (const d of doors) {
      ctx.strokeStyle = pal.ground
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(pad + d.x1 * cell, pad + d.y1 * cell)
      ctx.lineTo(pad + d.x2 * cell, pad + d.y2 * cell)
      ctx.stroke()

      ctx.strokeStyle = pal.accent
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(pad + d.x1 * cell, pad + d.y1 * cell)
      ctx.lineTo(pad + d.x2 * cell, pad + d.y2 * cell)
      ctx.stroke()
    }

    drawFrameAndTitle(
      ctx,
      width,
      height,
      pal,
      lang === 'zh' ? titleZh : titleEn,
      opts.seed,
      opts.showLabels,
      opts.theme === 'pixel',
    )
  }

  return {
    kind: 'dwelling',
    seed: opts.seed,
    titleZh,
    titleEn,
    width,
    height,
    summaryZh: `${rooms.length} 间房 · ${doors.length + 1} 扇门 · ${gw}×${gh} 格`,
    summaryEn: `${rooms.length} rooms · ${doors.length + 1} doors · ${gw}×${gh} tiles`,
    svg: drawCanvasToSvgWrapper(width, height, pal, svgParts.join('\n'), lang === 'zh' ? titleZh : titleEn, opts.showLabels),
    json: { kind: 'dwelling', seed: opts.seed, width: gw, height: gh, rooms, doors },
    draw,
  }
}

/* ============================================================================
 * 3. VILLAGE GENERATOR (Crossroads, River, Cottages, Fields & Trees)
 * ========================================================================== */
function buildVillage(opts: FantasyMapOptions, lang: 'zh' | 'en'): GeneratedMapResult {
  const rng = createRng(`${opts.seed}|village|${opts.size}`)
  const pal = PALETTES[opts.theme]
  const { w: width, h: height } = canvasDims(opts.size)
  const cx = width * randRange(rng, 0.44, 0.56)
  const cy = height * randRange(rng, 0.44, 0.56)

  // 3-4 radial dirt roads from village square
  const roadCount = randInt(rng, 3, 4)
  const roads: { x1: number; y1: number; mx: number; my: number; x2: number; y2: number }[] = []
  for (let i = 0; i < roadCount; i++) {
    const a = (i * Math.PI * 2) / roadCount + randRange(rng, -0.35, 0.35)
    const len = Math.max(width, height) * 0.72
    const x2 = cx + Math.cos(a) * len
    const y2 = cy + Math.sin(a) * len
    const perpA = a + Math.PI / 2
    const bend = randRange(rng, -55, 55)
    roads.push({
      x1: cx,
      y1: cy,
      mx: (cx + x2) * 0.5 + Math.cos(perpA) * bend,
      my: (cy + y2) * 0.5 + Math.sin(perpA) * bend,
      x2,
      y2,
    })
  }

  // Optional meandering river
  const riverY = height * randRange(rng, 0.68, 0.78)
  const riverCtrlY = riverY + randRange(rng, -60, 60)

  // Cottages scattered near roads
  const houseTarget = opts.size === 'small' ? 14 : opts.size === 'large' ? 30 : 22
  const houses: { x: number; y: number; w: number; h: number; angle: number }[] = []
  for (let attempt = 0; attempt < 260 && houses.length < houseTarget; attempt++) {
    const road = pick(rng, roads)
    const t = randRange(rng, 0.14, 0.62)
    const rx = (1 - t) * (1 - t) * road.x1 + 2 * (1 - t) * t * road.mx + t * t * road.x2
    const ry = (1 - t) * (1 - t) * road.y1 + 2 * (1 - t) * t * road.my + t * t * road.y2
    const angle = Math.atan2(road.y2 - road.y1, road.x2 - road.x1)
    const side = rng() > 0.5 ? 1 : -1
    const dist = randRange(rng, 26, 62)
    const hx = rx + Math.cos(angle + (Math.PI / 2) * side) * dist
    const hy = ry + Math.sin(angle + (Math.PI / 2) * side) * dist
    if (hx < 52 || hy < 64 || hx > width - 52 || hy > height - 52) continue
    if (opts.water && Math.abs(hy - riverY) < 34) continue
    const hw = randRange(rng, 22, 38)
    const hh = randRange(rng, 16, 26)
    if (houses.some((h) => Math.hypot(h.x - hx, h.y - hy) < 42)) continue
    houses.push({ x: hx, y: hy, w: hw, h: hh, angle: angle + randRange(rng, -0.15, 0.15) })
  }

  // Crop fields on outskirts
  const fields: { x: number; y: number; w: number; h: number; angle: number }[] = []
  for (let i = 0; i < 6; i++) {
    const fx = randRange(rng, 70, width - 170)
    const fy = randRange(rng, 75, height - 150)
    if (Math.hypot(fx - cx, fy - cy) < 130) continue
    if (houses.some((h) => Math.hypot(h.x - fx, h.y - fy) < 75)) continue
    fields.push({ x: fx, y: fy, w: randRange(rng, 70, 120), h: randRange(rng, 45, 80), angle: randRange(rng, -0.4, 0.4) })
  }

  // Trees
  const trees: { x: number; y: number; r: number }[] = []
  for (let i = 0; i < 65; i++) {
    const tx = randRange(rng, 32, width - 32)
    const ty = randRange(rng, 54, height - 32)
    if (Math.hypot(tx - cx, ty - cy) < 45) continue
    if (houses.some((h) => Math.hypot(h.x - tx, h.y - ty) < 30)) continue
    trees.push({ x: tx, y: ty, r: randRange(rng, 7, 15) })
  }

  const titleZh = `${pick(rng, ['绿溪', '风车', '白桦', '石桥', '麦穗', '暮光'])}${pick(rng, ['村', '镇', '庄', '屯'])}`
  const titleEn = `${pick(rng, ['Greenbrook', 'Millfield', 'Birchwood', 'Stonebridge', 'Oakhaven'])} ${pick(rng, ['Village', 'Hamlet', 'Crossing'])}`

  const svgParts: string[] = []
  for (const r of roads) {
    svgParts.push(
      `<path d="M${r.x1.toFixed(1)},${r.y1.toFixed(1)} Q${r.mx.toFixed(1)},${r.my.toFixed(1)} ${r.x2.toFixed(1)},${r.y2.toFixed(1)}" stroke="${pal.road}" stroke-width="18" fill="none" stroke-linecap="round" />`,
    )
  }
  for (const h of houses) {
    svgParts.push(
      `<rect x="${(-h.w / 2).toFixed(1)}" y="${(-h.h / 2).toFixed(1)}" width="${h.w.toFixed(1)}" height="${h.h.toFixed(1)}" transform="translate(${h.x.toFixed(1)},${h.y.toFixed(1)}) rotate(${((h.angle * 180) / Math.PI).toFixed(1)})" fill="${pal.roof}" stroke="${pal.ink}" stroke-width="1.6" />`,
    )
  }

  const draw = (canvas: HTMLCanvasElement) => {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = pal.paper
    ctx.fillRect(0, 0, width, height)

    // Crop fields with furrow hatching
    for (const f of fields) {
      ctx.save()
      ctx.translate(f.x, f.y)
      ctx.rotate(f.angle)
      ctx.fillStyle = pal.groundAlt
      ctx.strokeStyle = pal.hatch
      ctx.lineWidth = 1
      ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h)
      ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h)
      for (let y = -f.h / 2 + 6; y < f.h / 2; y += 6) {
        ctx.beginPath()
        ctx.moveTo(-f.w / 2 + 3, y)
        ctx.lineTo(f.w / 2 - 3, y)
        ctx.stroke()
      }
      ctx.restore()
    }

    // River
    if (opts.water) {
      ctx.strokeStyle = pal.water
      ctx.lineWidth = 30
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(0, riverY)
      ctx.quadraticCurveTo(width * 0.5, riverCtrlY, width, riverY - 24)
      ctx.stroke()

      ctx.strokeStyle = pal.waterStroke
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(0, riverY - 14)
      ctx.quadraticCurveTo(width * 0.5, riverCtrlY - 14, width, riverY - 38)
      ctx.moveTo(0, riverY + 14)
      ctx.quadraticCurveTo(width * 0.5, riverCtrlY + 14, width, riverY - 10)
      ctx.stroke()
    }

    // Dirt roads & village green
    ctx.strokeStyle = pal.road
    ctx.lineWidth = 18
    ctx.lineCap = 'round'
    for (const r of roads) {
      ctx.beginPath()
      ctx.moveTo(r.x1, r.y1)
      ctx.quadraticCurveTo(r.mx, r.my, r.x2, r.y2)
      ctx.stroke()
    }
    ctx.fillStyle = pal.road
    ctx.beginPath()
    ctx.arc(cx, cy, 24, 0, Math.PI * 2)
    ctx.fill()

    // Village well in center
    ctx.fillStyle = pal.water
    ctx.strokeStyle = pal.ink
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.arc(cx, cy, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Cottages with pitched ridge lines
    for (const h of houses) {
      ctx.save()
      ctx.translate(h.x, h.y)
      ctx.rotate(h.angle)
      ctx.fillStyle = pal.roofShadow
      ctx.fillRect(-h.w / 2 + 4, -h.h / 2 + 4, h.w, h.h)
      ctx.fillStyle = pal.roof
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 1.6
      ctx.fillRect(-h.w / 2, -h.h / 2, h.w, h.h)
      ctx.strokeRect(-h.w / 2, -h.h / 2, h.w, h.h)
      // Roof ridge
      ctx.beginPath()
      ctx.moveTo(-h.w / 2 + 3, 0)
      ctx.lineTo(h.w / 2 - 3, 0)
      ctx.stroke()
      ctx.restore()
    }

    // Trees
    for (const t of trees) {
      ctx.fillStyle = pal.tree
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    drawFrameAndTitle(
      ctx,
      width,
      height,
      pal,
      lang === 'zh' ? titleZh : titleEn,
      opts.seed,
      opts.showLabels,
      opts.theme === 'pixel',
    )
  }

  return {
    kind: 'village',
    seed: opts.seed,
    titleZh,
    titleEn,
    width,
    height,
    summaryZh: `${houses.length} 栋村舍 · ${fields.length} 块农田 · ${roads.length} 条乡道`,
    summaryEn: `${houses.length} cottages · ${fields.length} crop fields · ${roads.length} roads`,
    svg: drawCanvasToSvgWrapper(width, height, pal, svgParts.join('\n'), lang === 'zh' ? titleZh : titleEn, opts.showLabels),
    json: { kind: 'village', seed: opts.seed, width, height, center: { x: cx, y: cy }, roads, houses, fields, trees },
    draw,
  }
}

/* ============================================================================
 * 4. MEDIEVAL CITY GENERATOR (Curtain Wall, Bastions, Plaza, Citadel & Wards)
 * ========================================================================== */
function buildCity(opts: FantasyMapOptions, lang: 'zh' | 'en'): GeneratedMapResult {
  const rng = createRng(`${opts.seed}|city|${opts.size}`)
  const pal = PALETTES[opts.theme]
  const { w: width, h: height } = canvasDims(opts.size)
  const cx = width * 0.5
  const cy = height * 0.52
  const baseR = Math.min(width, height) * 0.34

  // Irregular polygonal city wall with corner towers
  const wallSides = opts.size === 'small' ? 8 : opts.size === 'large' ? 12 : 10
  const wallPts: { x: number; y: number; gate?: boolean }[] = []
  for (let i = 0; i < wallSides; i++) {
    const a = (i * Math.PI * 2) / wallSides + randRange(rng, -0.08, 0.08)
    const r = baseR * randRange(rng, 0.85, 1.12)
    wallPts.push({
      x: cx + Math.cos(a) * r * 1.18,
      y: cy + Math.sin(a) * r * 0.92,
      gate: i % Math.max(2, Math.floor(wallSides / 3)) === 0,
    })
  }

  // Dense medieval blocks packed inside the wall polygon
  const blockCount = opts.size === 'small' ? 55 : opts.size === 'large' ? 125 : 85
  const blocks: { x: number; y: number; w: number; h: number; angle: number; citadel?: boolean }[] = []
  // Citadel keep near top-center inside wall
  const keepX = cx + randRange(rng, -40, 40)
  const keepY = cy - baseR * 0.34
  blocks.push({ x: keepX, y: keepY, w: 54, h: 40, angle: 0, citadel: true })

  for (let attempt = 0; attempt < 900 && blocks.length < blockCount; attempt++) {
    const a = rng() * Math.PI * 2
    const rad = Math.sqrt(rng()) * baseR * 0.82
    if (rad < 36) continue // leave central market plaza open
    const bx = cx + Math.cos(a) * rad * 1.12
    const by = cy + Math.sin(a) * rad * 0.86
    const bw = randRange(rng, 16, 32)
    const bh = randRange(rng, 12, 22)
    if (blocks.some((b) => Math.hypot(b.x - bx, b.y - by) < (b.w + bw) * 0.56)) continue
    blocks.push({ x: bx, y: by, w: bw, h: bh, angle: a + Math.PI / 2 + randRange(rng, -0.25, 0.25) })
  }

  const titleZh = `${pick(rng, ['白石', '银盾', '红砖', '王冠', '高塔', '灰港'])}${pick(rng, ['城', '要塞', '自由市', '堡'])}`
  const titleEn = `${pick(rng, ['Whitestone', 'Silvershield', 'Crownfall', 'Highspire', 'Grayport'])} ${pick(rng, ['City', 'Citadel', 'Keep'])}`

  const wallPath = `M${wallPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L')}Z`
  const svgParts = [
    `<path d="${wallPath}" fill="${pal.ground}" stroke="${pal.wall}" stroke-width="5" />`,
    ...blocks.map(
      (b) =>
        `<rect x="${(-b.w / 2).toFixed(1)}" y="${(-b.h / 2).toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" transform="translate(${b.x.toFixed(1)},${b.y.toFixed(1)}) rotate(${((b.angle * 180) / Math.PI).toFixed(1)})" fill="${b.citadel ? pal.accent : pal.roof}" stroke="${pal.ink}" stroke-width="1.3" />`,
    ),
  ]

  const draw = (canvas: HTMLCanvasElement) => {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = pal.paper
    ctx.fillRect(0, 0, width, height)

    // Optional river along south edge
    if (opts.water) {
      ctx.strokeStyle = pal.water
      ctx.lineWidth = 44
      ctx.beginPath()
      ctx.moveTo(0, height * 0.86)
      ctx.quadraticCurveTo(width * 0.5, height * 0.78, width, height * 0.88)
      ctx.stroke()
      ctx.strokeStyle = pal.waterStroke
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(0, height * 0.86 - 20)
      ctx.quadraticCurveTo(width * 0.5, height * 0.78 - 20, width, height * 0.88 - 20)
      ctx.stroke()
    }

    // Main approach highways from gates
    ctx.strokeStyle = pal.road
    ctx.lineWidth = 14
    for (const p of wallPts) {
      if (!p.gate) continue
      const dx = p.x - cx
      const dy = p.y - cy
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + dx * 2.2, cy + dy * 2.2)
      ctx.stroke()
    }

    // Walled city ground
    ctx.beginPath()
    wallPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.closePath()
    ctx.fillStyle = pal.ground
    ctx.fill()

    // Inner ring avenue + central plaza
    ctx.strokeStyle = pal.road
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.ellipse(cx, cy, baseR * 0.54, baseR * 0.42, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = pal.road
    ctx.beginPath()
    ctx.arc(cx, cy, 26, 0, Math.PI * 2)
    ctx.fill()

    // Building blocks
    for (const b of blocks) {
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(b.angle)
      ctx.fillStyle = pal.roofShadow
      ctx.fillRect(-b.w / 2 + 3, -b.h / 2 + 3, b.w, b.h)
      ctx.fillStyle = b.citadel ? pal.accent : pal.roof
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = b.citadel ? 2 : 1.2
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h)
      ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h)
      ctx.restore()
    }

    // Curtain wall & watchtowers/gates
    ctx.beginPath()
    wallPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.closePath()
    ctx.strokeStyle = pal.wall
    ctx.lineWidth = 5.5
    ctx.stroke()

    for (const p of wallPts) {
      ctx.fillStyle = p.gate ? pal.accent : pal.wall
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.gate ? 8 : 5.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    drawFrameAndTitle(
      ctx,
      width,
      height,
      pal,
      lang === 'zh' ? titleZh : titleEn,
      opts.seed,
      opts.showLabels,
      opts.theme === 'pixel',
    )
  }

  return {
    kind: 'city',
    seed: opts.seed,
    titleZh,
    titleEn,
    width,
    height,
    summaryZh: `${blocks.length} 座建筑街区 · ${wallPts.length} 座箭塔 · ${wallPts.filter((p) => p.gate).length} 座城门`,
    summaryEn: `${blocks.length} building blocks · ${wallPts.length} towers · ${wallPts.filter((p) => p.gate).length} gates`,
    svg: drawCanvasToSvgWrapper(width, height, pal, svgParts.join('\n'), lang === 'zh' ? titleZh : titleEn, opts.showLabels),
    json: { kind: 'city', seed: opts.seed, width, height, center: { x: cx, y: cy }, wall: wallPts, blocks },
    draw,
  }
}

/* ============================================================================
 * 5. REALM / OVERWORLD MAP GENERATOR (Coastlines, Peaks, Forests & Routes)
 * ========================================================================== */
function buildRealm(opts: FantasyMapOptions, lang: 'zh' | 'en'): GeneratedMapResult {
  const rng = createRng(`${opts.seed}|realm|${opts.size}`)
  const pal = PALETTES[opts.theme]
  const gw = opts.size === 'small' ? 56 : opts.size === 'large' ? 88 : 72
  const gh = opts.size === 'small' ? 38 : opts.size === 'large' ? 60 : 48
  const cell = opts.theme === 'pixel' ? 12 : 13
  const width = gw * cell
  const height = gh * cell

  // Deterministic 2D value noise for elevation
  const noiseGrid = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => rng()))
  const sampleNoise = (x: number, y: number, freq: number) => {
    const fx = (x / gw) * freq
    const fy = (y / gh) * freq
    const x0 = Math.floor(fx) % 15
    const y0 = Math.floor(fy) % 15
    const tx = fx - Math.floor(fx)
    const ty = fy - Math.floor(fy)
    const u = tx * tx * (3 - 2 * tx)
    const v = ty * ty * (3 - 2 * ty)
    const a = noiseGrid[y0][x0]
    const b = noiseGrid[y0][x0 + 1]
    const c = noiseGrid[y0 + 1][x0]
    const d = noiseGrid[y0 + 1][x0 + 1]
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v
  }

  const elev: number[][] = Array.from({ length: gh }, (_, y) =>
    Array.from({ length: gw }, (_, x) => {
      const nx = (x - gw / 2) / (gw * 0.48)
      const ny = (y - gh / 2) / (gh * 0.48)
      const falloff = Math.max(0, 1 - (nx * nx + ny * ny) * 0.92)
      const n =
        sampleNoise(x, y, 3.2) * 0.58 +
        sampleNoise(x + 7, y + 3, 6.8) * 0.28 +
        sampleNoise(x + 13, y + 11, 12) * 0.14
      return n * 0.72 + falloff * 0.45 - 0.12
    }),
  )

  const landCells: [number, number][] = []
  const peaks: [number, number][] = []
  const forests: [number, number][] = []
  for (let y = 2; y < gh - 2; y++) {
    for (let x = 2; x < gw - 2; x++) {
      const e = elev[y][x]
      if (e >= 0.46) {
        landCells.push([x, y])
        if (e > 0.74 && (x + y) % 2 === 0 && rng() < 0.42) peaks.push([x, y])
        else if (e > 0.54 && e < 0.7 && rng() < 0.14) forests.push([x, y])
      }
    }
  }

  // Settlements placed across habitable lowlands
  const settlementCount = opts.size === 'small' ? 5 : opts.size === 'large' ? 10 : 7
  const settlements: { x: number; y: number; capital: boolean; nameZh: string; nameEn: string }[] = []
  const placeNames: [string, string][] = [
    ['王都', 'Kinghold'],
    ['霜港', 'Frostport'],
    ['赤岩', 'Redrock'],
    ['银松', 'Silverpine'],
    ['雾湾', 'Mistbay'],
    ['铁岭', 'Ironridge'],
    ['晨星', 'Dawnstar'],
    ['黑水', 'Blackwater'],
    ['金穗', 'Goldvale'],
    ['古堡', 'Oldkeep'],
  ]
  for (let attempt = 0; attempt < 300 && settlements.length < settlementCount; attempt++) {
    if (!landCells.length) break
    const [sx, sy] = pick(rng, landCells)
    if (elev[sy][sx] > 0.72) continue
    if (settlements.some((s) => Math.hypot(s.x - sx, s.y - sy) < 9)) continue
    const [nameZh, nameEn] = placeNames[settlements.length % placeNames.length]
    settlements.push({ x: sx, y: sy, capital: settlements.length === 0, nameZh, nameEn })
  }

  const titleZh = `${pick(rng, ['艾尔', '诺斯', '瓦伦', '索兰', '灰烬', '星海'])}${pick(rng, ['王国', '群岛', '大陆', '边疆'])}`
  const titleEn = `${pick(rng, ['Realm of Eloria', 'Northmarch', 'Valen Isles', 'Ashen Coast', 'Starfall Realm'])}`

  const svgParts: string[] = []
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (elev[y][x] >= 0.46) {
        svgParts.push(`<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${pal.ground}" />`)
      }
    }
  }

  const draw = (canvas: HTMLCanvasElement) => {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = opts.water ? pal.water : pal.paper
    ctx.fillRect(0, 0, width, height)

    // Landmass + coastal halo
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const e = elev[y][x]
        const tx = x * cell
        const ty = y * cell
        if (e >= 0.46) {
          ctx.fillStyle = e > 0.68 ? pal.groundAlt : pal.ground
          ctx.fillRect(tx, ty, cell, cell)
        } else if (e >= 0.41 && opts.water) {
          // Coastal shallow wave band
          ctx.fillStyle = pal.waterStroke
          ctx.globalAlpha = 0.22
          ctx.fillRect(tx, ty, cell, cell)
          ctx.globalAlpha = 1
        }
      }
    }

    // Crisp coastline contour
    ctx.strokeStyle = pal.ink
    ctx.lineWidth = 2
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        if (elev[y][x] < 0.46) continue
        const tx = x * cell
        const ty = y * cell
        if (elev[y - 1][x] < 0.46) {
          ctx.beginPath()
          ctx.moveTo(tx, ty)
          ctx.lineTo(tx + cell, ty)
          ctx.stroke()
        }
        if (elev[y + 1][x] < 0.46) {
          ctx.beginPath()
          ctx.moveTo(tx, ty + cell)
          ctx.lineTo(tx + cell, ty + cell)
          ctx.stroke()
        }
        if (elev[y][x - 1] < 0.46) {
          ctx.beginPath()
          ctx.moveTo(tx, ty)
          ctx.lineTo(tx, ty + cell)
          ctx.stroke()
        }
        if (elev[y][x + 1] < 0.46) {
          ctx.beginPath()
          ctx.moveTo(tx + cell, ty)
          ctx.lineTo(tx + cell, ty + cell)
          ctx.stroke()
        }
      }
    }

    // Forest canopies
    for (const [fx, fy] of forests) {
      const px = fx * cell + cell / 2
      const py = fy * cell + cell / 2
      ctx.fillStyle = pal.tree
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 0.9
      ctx.beginPath()
      ctx.arc(px, py, cell * 0.45, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    // Hand-drawn mountain peaks
    for (const [mx, my] of peaks) {
      const px = mx * cell + cell / 2
      const py = my * cell + cell / 2
      ctx.fillStyle = pal.paper
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(px - 8, py + 5)
      ctx.lineTo(px, py - 7)
      ctx.lineTo(px + 8, py + 5)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }

    // Dashed trade routes between neighboring settlements
    ctx.strokeStyle = pal.accent
    ctx.lineWidth = 1.4
    ctx.setLineDash([4, 4])
    for (let i = 1; i < settlements.length; i++) {
      const a = settlements[i]
      let nearest = settlements[0]
      let bestD = Infinity
      for (let j = 0; j < i; j++) {
        const d = Math.hypot(settlements[j].x - a.x, settlements[j].y - a.y)
        if (d < bestD) {
          bestD = d
          nearest = settlements[j]
        }
      }
      ctx.beginPath()
      ctx.moveTo(a.x * cell + cell / 2, a.y * cell + cell / 2)
      ctx.lineTo(nearest.x * cell + cell / 2, nearest.y * cell + cell / 2)
      ctx.stroke()
    }
    ctx.setLineDash([])

    // Settlement icons & names
    for (const s of settlements) {
      const px = s.x * cell + cell / 2
      const py = s.y * cell + cell / 2
      ctx.fillStyle = s.capital ? pal.accent : pal.labelBg
      ctx.strokeStyle = pal.paper
      ctx.lineWidth = 1.5
      if (s.capital) {
        ctx.fillRect(px - 5, py - 5, 10, 10)
        ctx.strokeRect(px - 5, py - 5, 10, 10)
      } else {
        ctx.beginPath()
        ctx.arc(px, py, 4.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      if (opts.showLabels) {
        ctx.fillStyle = pal.ink
        ctx.font = s.capital ? 'bold 11px ui-sans-serif, sans-serif' : '10px ui-sans-serif, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillText(lang === 'zh' ? s.nameZh : s.nameEn, px, py + 7)
      }
    }

    drawFrameAndTitle(
      ctx,
      width,
      height,
      pal,
      lang === 'zh' ? titleZh : titleEn,
      opts.seed,
      opts.showLabels,
      opts.theme === 'pixel',
    )
  }

  return {
    kind: 'realm',
    seed: opts.seed,
    titleZh,
    titleEn,
    width,
    height,
    summaryZh: `${settlements.length} 座城镇 · ${peaks.length} 座山峰 · ${forests.length} 片林地`,
    summaryEn: `${settlements.length} settlements · ${peaks.length} peaks · ${forests.length} woods`,
    svg: drawCanvasToSvgWrapper(width, height, pal, svgParts.join('\n'), lang === 'zh' ? titleZh : titleEn, opts.showLabels),
    json: { kind: 'realm', seed: opts.seed, width: gw, height: gh, settlements, peaks, forests },
    draw,
  }
}

export function generateFantasyMap(
  kind: Exclude<FantasyMapKind, 'dungeon'>,
  opts: FantasyMapOptions,
  lang: 'zh' | 'en',
): GeneratedMapResult {
  if (kind === 'cave') return buildCave(opts, lang)
  if (kind === 'dwelling') return buildDwelling(opts, lang)
  if (kind === 'village') return buildVillage(opts, lang)
  if (kind === 'city') return buildCity(opts, lang)
  return buildRealm(opts, lang)
}
