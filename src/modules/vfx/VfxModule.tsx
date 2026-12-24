import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Download,
  EyeOff,
  Film,
  FlipHorizontal2,
  Layers,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import { downloadBlob } from '../../core/imageUtils.ts'
import { useI18n } from '../../core/i18n.tsx'
import {
  VFX_ANGLE_PRESETS,
  VFX_BACKDROPS,
  VFX_EFFECTS,
  VFX_EFFECT_MAP,
  VFX_FPS_CHOICES,
  VFX_PALETTES,
  VfxPlayer,
  buildVfxLayerBreakdown,
  exportVfxFramesZip,
  exportVfxGif,
  exportVfxGodotLayersZip,
  exportVfxLayerSpriteSheet,
  exportVfxSpriteSheet,
  getCategoriesForMode,
  getEffectMetrics,
  getOptionHint,
  getPaletteName,
  getPartGroupDescription,
  groupEffectOptions,
  isEffectVisibleInMode,
  loadCustomActorFromFile,
  mapLayerIdToFocusTarget,
  renderVfxSpriteSheetPreview,
  resolveViewProfile,
} from '../../lib/vfxEngine.ts'
import type {
  VfxExportSizeMode,
  VfxItem,
  VfxLayerBreakdown,
  VfxLayerItem,
  VfxPresetConfig,
  VfxSpriteSheetPreview,
  VfxViewMode,
} from '../../lib/vfxEngine.ts'
import type { PixelFxActor } from '../../vendor/pixelfx/core/index.js'

const INITIAL_BATCH = 24
const BATCH_STEP = 24
const STORAGE_PREFIX = 'dogame-toolkit-vfx-cfg:'

const isHexColor = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)

function storageKey(mode: VfxViewMode, id: string): string {
  return `${STORAGE_PREFIX}${mode}:${id}`
}

function readSavedConfig(mode: VfxViewMode, id: string): VfxPresetConfig | null {
  try {
    const raw = window.localStorage.getItem(storageKey(mode, id))
    return raw ? (JSON.parse(raw) as VfxPresetConfig) : null
  } catch {
    return null
  }
}

function writeSavedConfig(mode: VfxViewMode, id: string, cfg: VfxPresetConfig) {
  try {
    window.localStorage.setItem(storageKey(mode, id), JSON.stringify(cfg))
  } catch {
    // ignore quota errors
  }
}

function removeSavedConfig(mode: VfxViewMode, id: string) {
  try {
    window.localStorage.removeItem(storageKey(mode, id))
  } catch {
    // ignore storage errors
  }
}

/** Lightweight thumbnail tile controlled by the parent's single shared IntersectionObserver */
function VfxThumbTile({
  fx,
  viewMode,
  lang,
  onSelect,
  bindTile,
}: {
  fx: VfxItem
  viewMode: VfxViewMode
  lang: 'zh' | 'en'
  onSelect: (id: string) => void
  bindTile: (key: string, el: HTMLButtonElement | null, canvas: HTMLCanvasElement | null) => void
}) {
  const hostRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tileKey = `${viewMode}:${fx.id}`

  useEffect(() => {
    bindTile(tileKey, hostRef.current, canvasRef.current)
    return () => bindTile(tileKey, null, null)
  }, [tileKey, bindTile])

  return (
    <button
      ref={hostRef}
      type="button"
      data-vfx-key={tileKey}
      onClick={() => onSelect(fx.id)}
      className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface-1 text-left transition-all hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-md"
    >
      <div className="relative flex aspect-[6/5] w-full items-center justify-center overflow-hidden bg-zinc-950">
        <canvas
          ref={canvasRef}
          className="h-full w-full object-contain"
          style={{ imageRendering: 'pixelated' }}
        />
        <div className="pointer-events-none absolute top-1.5 right-1.5 flex gap-1">
          {viewMode === 'topdown' && fx.hasPreset && (
            <span className="rounded bg-amber-500/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-950">
              {lang === 'zh' ? '精选预设' : 'Tuned'}
            </span>
          )}
          {viewMode === 'topdown' && fx.supportsPerspective && (
            <span className="rounded bg-indigo-500/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
              {lang === 'zh' ? '俯视透视' : 'Top-Down'}
            </span>
          )}
          {viewMode === 'side' && fx.hasAct && (
            <span className="rounded bg-emerald-500/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-950">
              {lang === 'zh' ? '角色演出' : 'Acted'}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-1.5 px-3 py-2.5">
        <span className="truncate text-xs font-semibold text-ink group-hover:text-accent">
          {fx.name}
        </span>
        <span className="shrink-0 font-mono text-[11px] text-ink-dim">
          {fx.meta.loop ? 'loop' : `${+fx.meta.duration.toFixed(2)}s`}
        </span>
      </div>
    </button>
  )
}

/** Synchronized pixel-art canvas for a single isolated VFX layer card */
function VfxLayerPreviewCanvas({
  shots,
  frameIndex,
  frameTotal,
}: {
  shots: ImageData[]
  frameIndex: number
  frameTotal: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = canvasRef.current
    if (!cv || shots.length === 0) return
    const ratio = frameTotal > 1 ? frameIndex / frameTotal : 0
    const idx = Math.min(shots.length - 1, Math.max(0, Math.floor(ratio * shots.length)))
    const img = shots[idx]
    if (cv.width !== img.width || cv.height !== img.height) {
      cv.width = img.width
      cv.height = img.height
    }
    const ctx = cv.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.putImageData(img, 0, 0)
    }
  }, [shots, frameIndex, frameTotal])

  return (
    <canvas
      ref={canvasRef}
      className="max-h-full max-w-full object-contain"
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

export function VfxModule() {
  const { lang, tr } = useI18n()

  // Top-level perspective mode tab: Side-Scroller vs Top-Down
  const [viewMode, setViewMode] = useState<VfxViewMode>('topdown')
  const [category, setCategory] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_BATCH)

  // Detail modal state (null = closed)
  const [openId, setOpenId] = useState<string | null>(null)
  const fx = openId ? VFX_EFFECT_MAP[openId] ?? null : null
  const [stageTab, setStageTab] = useState<'anim' | 'sheet' | 'layers'>('anim')
  const [focusedLayerId, setFocusedLayerId] = useState<string | null>(null)
  const [presetScheme, setPresetScheme] = useState<'default' | 'recommended' | 'saved'>('default')
  const [hasSavedConfig, setHasSavedConfig] = useState<boolean>(false)

  const [opts, setOpts] = useState<Record<string, unknown>>({})
  const [flip, setFlip] = useState<boolean>(false)
  const [angleDeg, setAngleDeg] = useState<number>(0)
  const [bg, setBg] = useState<string>('grid')
  const [showActor, setShowActor] = useState<boolean>(true)
  const [useCustomActor, setUseCustomActor] = useState<boolean>(false)
  const [customActor, setCustomActor] = useState<PixelFxActor | null>(null)
  const [customActorName, setCustomActorName] = useState<string | null>(null)
  const [outFps, setOutFps] = useState<number>(15)
  const [speed, setSpeed] = useState<number>(1)
  const [playing, setPlaying] = useState<boolean>(true)
  const [sizeMode, setSizeMode] = useState<VfxExportSizeMode>('trim')
  const [frameIndex, setFrameIndex] = useState<number>(0)
  const [frameTotal, setFrameTotal] = useState<number>(1)
  const [busy, setBusy] = useState<boolean>(false)
  const [status, setStatus] = useState<string | null>(null)
  const [replayNonce, setReplayNonce] = useState<number>(0)

  const stageCanvasRef = useRef<HTMLCanvasElement>(null)
  const stagePlayerRef = useRef<VfxPlayer | null>(null)
  const actorFileInputRef = useRef<HTMLInputElement>(null)
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null)

  // Single shared IntersectionObserver & player cache for mounted gallery tiles
  const tileCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
  const tileElementsRef = useRef<Map<string, HTMLButtonElement>>(new Map())
  const tilePlayersRef = useRef<Map<string, VfxPlayer>>(new Map())
  const activeTileKeysRef = useRef<Set<string>>(new Set())
  const tileObserverRef = useRef<IntersectionObserver | null>(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const tileKey = (entry.target as HTMLElement).dataset.vfxKey
          if (!tileKey) continue
          if (entry.isIntersecting) {
            if (!tilePlayersRef.current.has(tileKey)) {
              const sepIdx = tileKey.indexOf(':')
              const mode = tileKey.slice(0, sepIdx) as VfxViewMode
              const id = tileKey.slice(sepIdx + 1)
              const item = VFX_EFFECT_MAP[id]
              const cv = tileCanvasesRef.current.get(tileKey)
              if (item && cv) {
                const profile = resolveViewProfile(item, mode)
                const saved = readSavedConfig(mode, id)
                const p = new VfxPlayer(
                  cv,
                  item,
                  item.isScreen ? 16 / 9 : 6 / 5,
                  item.isScreen ? 1 : 1.25,
                  12,
                  profile.disableAct,
                )
                p.opts = saved?.opts ? { ...profile.opts, ...saved.opts } : { ...profile.opts }
                p.flip = saved?.flip ?? profile.flip
                p.angleDeg = saved?.angleDeg ?? profile.angleDeg
                p.actor = saved?.actor ?? profile.actor
                p.setBg(saved?.bg ?? profile.bg)
                p.restart()
                p.render()
                tilePlayersRef.current.set(tileKey, p)
              }
            }
            activeTileKeysRef.current.add(tileKey)
          } else {
            activeTileKeysRef.current.delete(tileKey)
          }
        }
      },
      { rootMargin: '120px' },
    )
    tileObserverRef.current = observer
    tileElementsRef.current.forEach((el) => observer.observe(el))

    const activeKeys = activeTileKeysRef.current
    const players = tilePlayersRef.current
    return () => {
      observer.disconnect()
      tileObserverRef.current = null
      activeKeys.clear()
      players.clear()
    }
  }, [])

  const bindTile = useCallback(
    (tileKey: string, el: HTMLButtonElement | null, canvas: HTMLCanvasElement | null) => {
      const prevEl = tileElementsRef.current.get(tileKey)
      if (prevEl && prevEl !== el) {
        tileObserverRef.current?.unobserve(prevEl)
      }
      if (el && canvas) {
        tileElementsRef.current.set(tileKey, el)
        tileCanvasesRef.current.set(tileKey, canvas)
        tileObserverRef.current?.observe(el)
      } else {
        tileElementsRef.current.delete(tileKey)
        tileCanvasesRef.current.delete(tileKey)
        tilePlayersRef.current.delete(tileKey)
        activeTileKeysRef.current.delete(tileKey)
      }
    },
    [],
  )

  const sideTotal = useMemo(
    () => VFX_EFFECTS.filter((e) => isEffectVisibleInMode(e, 'side')).length,
    [],
  )
  const topdownTotal = useMemo(
    () => VFX_EFFECTS.filter((e) => isEffectVisibleInMode(e, 'topdown')).length,
    [],
  )

  const modeCategories = useMemo(() => getCategoriesForMode(viewMode), [viewMode])

  const filteredEffects = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = VFX_EFFECTS.filter((item) => {
      if (!isEffectVisibleInMode(item, viewMode)) return false
      if (category !== 'all' && item.cat !== category) return false
      if (!q) return true
      return (
        item.id.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.meta.desc.toLowerCase().includes(q) ||
        item.meta.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
    // In top-down mode, float tuned/perspective-adapted effects first when browsing "all"
    if (viewMode === 'topdown' && category === 'all' && !q) {
      return [...list].sort((a, b) => {
        const sa = (a.hasPreset ? 2 : 0) + (a.supportsPerspective ? 1 : 0)
        const sb = (b.hasPreset ? 2 : 0) + (b.supportsPerspective ? 1 : 0)
        return sb - sa
      })
    }
    return list
  }, [viewMode, category, search])

  const handleSwitchViewMode = (nextMode: VfxViewMode) => {
    if (nextMode === viewMode) return
    setViewMode(nextMode)
    setCategory('all')
    setVisibleCount(INITIAL_BATCH)
    setOpenId(null)
    setStageTab('anim')
    stagePlayerRef.current = null
  }

  const handleChangeCategory = (next: string) => {
    setCategory(next)
    setVisibleCount(INITIAL_BATCH)
  }

  const handleChangeSearch = (next: string) => {
    setSearch(next)
    setVisibleCount(INITIAL_BATCH)
  }

  const renderedEffects = useMemo(
    () => filteredEffects.slice(0, visibleCount),
    [filteredEffects, visibleCount],
  )
  const hasMore = visibleCount < filteredEffects.length

  // Bottom sentinel observer: progressively appends next batch of 24 as user scrolls down
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current
    if (!sentinel || !hasMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((n) => Math.min(filteredEffects.length, n + BATCH_STEP))
        }
      },
      { rootMargin: '360px' },
    )
    io.observe(sentinel)
    return () => io.disconnect()
  }, [hasMore, filteredEffects.length])

  // Single shared animation loop: when modal is open, only tick the detail preview
  useEffect(() => {
    let rafId = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!document.hidden) {
        if (stagePlayerRef.current) {
          stagePlayerRef.current.tick(dt)
        } else {
          activeTileKeysRef.current.forEach((tileKey) => {
            tilePlayersRef.current.get(tileKey)?.tick(dt)
          })
        }
      }
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafId)
  }, [])

  // Open detail modal with the active tab's perspective profile + saved local overrides
  const handleOpenEffect = useCallback(
    (id: string) => {
      const next = VFX_EFFECT_MAP[id]
      if (!next) return
      const profile = resolveViewProfile(next, viewMode, true)
      const saved = readSavedConfig(viewMode, id)
      setOpenId(id)
      setFocusedLayerId(null)
      setHasSavedConfig(!!saved)
      setPresetScheme(
        saved ? 'saved' : viewMode === 'topdown' && next.hasPreset ? 'recommended' : 'default',
      )
      setOpts(saved?.opts ? { ...profile.opts, ...structuredClone(saved.opts) } : profile.opts)
      setFlip(saved?.flip ?? profile.flip)
      setAngleDeg(saved?.angleDeg ?? profile.angleDeg)
      setBg(saved?.bg ?? profile.bg)
      setShowActor(saved?.actor ?? profile.actor)
      setSizeMode(saved?.sizeMode ?? (profile.trim ? 'trim' : 'native'))
      setPlaying(true)
      setStatus(
        saved
          ? tr(
              `已加载「${viewMode === 'topdown' ? '俯视角' : '横版'}」本地保存配置。`,
              `Loaded saved ${viewMode} config.`,
            )
          : viewMode === 'topdown' && next.hasPreset
            ? tr('已应用内置俯视角推荐预设。', 'Applied built-in top-down preset.')
            : null,
      )
    },
    [viewMode, tr],
  )

  const handleCloseModal = useCallback(() => {
    setOpenId(null)
    setStageTab('anim')
    stagePlayerRef.current = null
  }, [])

  const currentIndex = useMemo(
    () => (openId ? filteredEffects.findIndex((item) => item.id === openId) : -1),
    [filteredEffects, openId],
  )

  const handleStepEffect = useCallback(
    (delta: number) => {
      if (currentIndex < 0 || filteredEffects.length <= 1) return
      const nextIdx = (currentIndex + delta + filteredEffects.length) % filteredEffects.length
      handleOpenEffect(filteredEffects[nextIdx].id)
    },
    [currentIndex, filteredEffects, handleOpenEffect],
  )

  // Keyboard shortcuts when modal is open
  useEffect(() => {
    if (!openId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseModal()
      } else if (
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault()
        handleStepEffect(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openId, handleCloseModal, handleStepEffect])

  // Rebuild stage player when modal opens or switches effect/mode
  const disableAct = viewMode === 'topdown'
  useEffect(() => {
    const cv = stageCanvasRef.current
    if (!cv || !fx) {
      stagePlayerRef.current = null
      return
    }
    const p = new VfxPlayer(
      cv,
      fx,
      fx.isScreen ? 16 / 9 : 16 / 10,
      fx.isScreen ? 1 : 1.55,
      15,
      disableAct,
    )
    p.onFrame = (fi, total) => {
      setFrameIndex(fi)
      setFrameTotal(total)
    }
    stagePlayerRef.current = p
    return () => {
      p.onFrame = undefined
      stagePlayerRef.current = null
    }
  }, [fx, disableAct])

  // Sync live state into stage player
  useEffect(() => {
    const p = stagePlayerRef.current
    if (!p || !fx) return
    p.opts = opts
    p.flip = flip
    p.angleDeg = viewMode === 'topdown' ? angleDeg : 0
    p.actor = showActor
    p.useCustomActor = useCustomActor
    p.customActor = customActor
    p.outFps = outFps
    p.speed = speed
    p.setBg(bg)
    p.restart()
    p.render()
  }, [
    fx,
    viewMode,
    opts,
    flip,
    angleDeg,
    bg,
    showActor,
    useCustomActor,
    customActor,
    outFps,
    speed,
    replayNonce,
  ])

  useEffect(() => {
    const p = stagePlayerRef.current
    if (p) p.playing = playing && stageTab !== 'sheet'
  }, [fx, playing, stageTab])

  const handleScrubFrame = (nextFrame: number) => {
    const p = stagePlayerRef.current
    if (!p) return
    setPlaying(false)
    p.playing = false
    p.seekFrame(nextFrame)
  }

  const handleStepFrame = (delta: number) => {
    const p = stagePlayerRef.current
    if (!p || frameTotal <= 1) return
    setPlaying(false)
    p.playing = false
    const next = (frameIndex + delta + frameTotal) % frameTotal
    p.seekFrame(next)
  }

  const metrics = useMemo(
    () => (fx ? getEffectMetrics(fx, opts, outFps) : null),
    [fx, opts, outFps],
  )

  const sheetPreview = useMemo<VfxSpriteSheetPreview | null>(() => {
    if (stageTab !== 'sheet' || !fx) return null
    return renderVfxSpriteSheetPreview({
      fx,
      opts,
      flip,
      angleDeg: viewMode === 'topdown' ? angleDeg : 0,
      actor: showActor,
      disableAct,
      useCustomActor,
      customActor,
      outFps,
      sizeMode,
    })
  }, [
    stageTab,
    fx,
    opts,
    flip,
    angleDeg,
    viewMode,
    showActor,
    disableAct,
    useCustomActor,
    customActor,
    outFps,
    sizeMode,
  ])

  const [layerBreakdownState, setLayerBreakdownState] = useState<{
    key: string
    fxId: string
    data: VfxLayerBreakdown
  } | null>(null)

  const layerRequestKey = useMemo(() => {
    if (stageTab !== 'layers' || !fx) return null
    return JSON.stringify({
      id: fx.id,
      opts,
      flip,
      angleDeg: viewMode === 'topdown' ? angleDeg : 0,
      showActor,
      disableAct,
      useCustomActor,
      customActorName,
      outFps,
      sizeMode,
    })
  }, [
    stageTab,
    fx,
    opts,
    flip,
    angleDeg,
    viewMode,
    showActor,
    disableAct,
    useCustomActor,
    customActorName,
    outFps,
    sizeMode,
  ])

  useEffect(() => {
    if (!layerRequestKey || !fx) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const data = buildVfxLayerBreakdown({
        fx,
        opts,
        flip,
        angleDeg: viewMode === 'topdown' ? angleDeg : 0,
        actor: showActor,
        disableAct,
        useCustomActor,
        customActor,
        outFps,
        sizeMode,
      })
      if (!cancelled) {
        setLayerBreakdownState({ key: layerRequestKey, fxId: fx.id, data })
      }
    }, 30)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    layerRequestKey,
    fx,
    opts,
    flip,
    angleDeg,
    viewMode,
    showActor,
    disableAct,
    useCustomActor,
    customActor,
    outFps,
    sizeMode,
  ])

  const layerBreakdown =
    layerRequestKey && layerBreakdownState && layerBreakdownState.fxId === fx?.id
      ? layerBreakdownState.data
      : null
  const layersLoading = Boolean(layerRequestKey && layerBreakdownState?.key !== layerRequestKey)

  const focusedLayer = useMemo(
    () =>
      focusedLayerId && layerBreakdown
        ? layerBreakdown.layers.find((l) => l.id === focusedLayerId) ?? null
        : null,
    [focusedLayerId, layerBreakdown],
  )

  const handleDisableLayer = (layer: VfxLayerItem) => {
    if (!fx) return
    if (layer.id.startsWith('opt_')) {
      const key = layer.id.slice(4)
      const def = fx.meta.options?.[key]
      setOptionValue(key, false, def)
      setFocusedLayerId(null)
      setStatus(tr(`已关闭图层「${layer.labelZh}」。`, `Disabled layer "${layer.labelEn}".`))
    } else if (layer.id.startsWith('part_')) {
      const group = layer.id.slice(5)
      setPartValue(group, 'on', false, true)
      setFocusedLayerId(null)
      setStatus(tr(`已关闭粒子层「${layer.labelZh}」。`, `Disabled particle layer "${layer.labelEn}".`))
    }
  }

  const handleExportSingleLayer = async (layer: VfxLayerItem) => {
    const params = buildExportParams()
    if (!params || busy) return
    setBusy(true)
    try {
      const res = await exportVfxLayerSpriteSheet(params, layer)
      downloadBlob(res.pngBlob, `${res.safeName}_${viewMode}_sheet.png`)
      setStatus(
        tr(
          `已导出图层「${layer.labelZh}」精灵表：${res.frameCount} 帧 · 单帧 ${res.frameW}×${res.frameH}px。`,
          `Exported layer "${layer.labelEn}" sheet: ${res.frameCount}f @ ${res.frameW}×${res.frameH}px.`,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const setOptionValue = (key: string, val: unknown, def: unknown) => {
    setOpts((prev) => {
      const next = { ...prev }
      if (val === def) delete next[key]
      else next[key] = val
      return next
    })
  }

  const setPartValue = (
    group: string,
    prop: 'on' | 'amount' | 'life',
    val: boolean | number,
    def: boolean | number,
  ) => {
    setOpts((prev) => {
      const prevParts = (prev.parts as Record<string, Record<string, unknown>>) ?? {}
      const nextParts: Record<string, Record<string, unknown>> = { ...prevParts }
      const nextGroup: Record<string, unknown> = { ...(nextParts[group] ?? {}) }
      if (val === def) delete nextGroup[prop]
      else nextGroup[prop] = val
      if (Object.keys(nextGroup).length > 0) nextParts[group] = nextGroup
      else delete nextParts[group]
      const next = { ...prev }
      if (Object.keys(nextParts).length > 0) next.parts = nextParts
      else delete next.parts
      return next
    })
  }

  const handleSwitchPresetScheme = (scheme: 'default' | 'recommended' | 'saved') => {
    if (!fx) return
    if (scheme === 'saved') {
      const saved = readSavedConfig(viewMode, fx.id)
      if (!saved) return
      const base = resolveViewProfile(fx, viewMode, true)
      setPresetScheme('saved')
      setOpts(saved.opts ? { ...base.opts, ...structuredClone(saved.opts) } : base.opts)
      setFlip(saved.flip ?? base.flip)
      setAngleDeg(saved.angleDeg ?? base.angleDeg)
      setBg(saved.bg ?? base.bg)
      setShowActor(saved.actor ?? base.actor)
      setSizeMode(saved.sizeMode ?? (base.trim ? 'trim' : 'native'))
      setStatus(tr('已切换到「我的保存」方案。', 'Switched to My Saved scheme.'))
      return
    }
    const usePreset = scheme === 'recommended'
    const profile = resolveViewProfile(fx, viewMode, usePreset)
    setPresetScheme(scheme)
    setOpts(profile.opts)
    setFlip(profile.flip)
    setAngleDeg(profile.angleDeg)
    setBg(profile.bg)
    setShowActor(profile.actor)
    setSizeMode(profile.trim ? 'trim' : 'native')
    setStatus(
      usePreset
        ? tr('已切换到「推荐预设」方案。', 'Switched to Recommended preset.')
        : tr('已切换到「默认参数」方案。', 'Switched to Default parameters.'),
    )
  }

  const handleSaveLocalConfig = () => {
    if (!fx || !metrics) return
    const payload: VfxPresetConfig = {
      opts,
      flip,
      angleDeg,
      bg,
      actor: showActor,
      usePlayer: useCustomActor,
      sizeMode,
      duration: metrics.duration,
      updatedAt: new Date().toISOString(),
    }
    writeSavedConfig(viewMode, fx.id, payload)
    setHasSavedConfig(true)
    setPresetScheme('saved')
    // Also refresh matching thumbnail if cached
    const thumb = tilePlayersRef.current.get(`${viewMode}:${fx.id}`)
    if (thumb) {
      thumb.opts = { ...opts }
      thumb.flip = flip
      thumb.angleDeg = viewMode === 'topdown' ? angleDeg : 0
      thumb.actor = showActor
      thumb.setBg(bg)
      thumb.restart()
      thumb.render()
    }
    setStatus(
      tr(
        `已保存到「${viewMode === 'topdown' ? '俯视角' : '横版'}」本地配置（${metrics.duration.toFixed(2)}s）。`,
        `Saved to ${viewMode} browser config (${metrics.duration.toFixed(2)}s).`,
      ),
    )
  }

  const handleResetDefault = () => {
    if (!fx) return
    removeSavedConfig(viewMode, fx.id)
    const profile = resolveViewProfile(fx, viewMode, false)
    setHasSavedConfig(false)
    setPresetScheme('default')
    setOpts(profile.opts)
    setFlip(profile.flip)
    setAngleDeg(profile.angleDeg)
    setBg(profile.bg)
    setShowActor(profile.actor)
    setSizeMode('trim')
    setStatus(
      tr(
        `已清除保存并恢复「${viewMode === 'topdown' ? '俯视角' : '横版'}」默认参数。`,
        `Cleared saved config and reset to ${viewMode} defaults.`,
      ),
    )
  }

  const handleCopyConfigJson = async () => {
    if (!fx || !metrics) return
    const payload = {
      id: fx.id,
      viewMode,
      fps: outFps,
      opts,
      flip,
      angleDeg: viewMode === 'topdown' ? angleDeg : 0,
      bg,
      actor: showActor,
      sizeMode,
      duration: Number(metrics.duration.toFixed(3)),
    }
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
    setStatus(tr('已复制当前参数 JSON 到剪贴板。', 'Copied parameter JSON to clipboard.'))
  }

  const handleUploadCustomActor = async (file: File | undefined) => {
    if (!file) return
    try {
      const loaded = await loadCustomActorFromFile(file)
      setCustomActor(loaded)
      setCustomActorName(file.name)
      setUseCustomActor(true)
      setStatus(
        tr(
          `已加载自定义角色「${file.name}」（${loaded.w}×${loaded.h}px），脚底已对齐原点。`,
          `Loaded custom sprite "${file.name}" (${loaded.w}×${loaded.h}px), feet aligned.`,
        ),
      )
    } catch (err) {
      setStatus(err instanceof Error ? err.message : tr('角色加载失败。', 'Failed to load sprite.'))
    }
  }

  const buildExportParams = () => {
    if (!fx) return null
    return {
      fx,
      opts,
      flip,
      angleDeg: viewMode === 'topdown' ? angleDeg : 0,
      actor: showActor,
      disableAct,
      useCustomActor,
      customActor,
      outFps,
      sizeMode,
    }
  }

  const handleExportSheetPng = async () => {
    const params = buildExportParams()
    if (!params || busy) return
    setBusy(true)
    try {
      const res = await exportVfxSpriteSheet(params)
      downloadBlob(res.pngBlob, `${res.safeName}_${viewMode}_sheet.png`)
      setStatus(
        tr(
          `已导出精灵表：${res.frameCount} 帧 · 单帧 ${res.frameW}×${res.frameH}px（${res.cols}×${res.rows}）· Godot 偏移 (${res.godotOffsetX}, ${res.godotOffsetY})。`,
          `Exported sheet: ${res.frameCount}f @ ${res.frameW}×${res.frameH}px (${res.cols}×${res.rows}), Godot offset (${res.godotOffsetX}, ${res.godotOffsetY}).`,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleExportSheetWithJson = async () => {
    const params = buildExportParams()
    if (!params || busy) return
    setBusy(true)
    try {
      const res = await exportVfxSpriteSheet(params)
      downloadBlob(res.pngBlob, `${res.safeName}_${viewMode}_sheet.png`)
      downloadBlob(
        new Blob([res.atlasJson], { type: 'application/json' }),
        `${res.safeName}_${viewMode}_sheet.json`,
      )
      setStatus(
        tr(
          `已导出精灵表 PNG + Atlas JSON（原点 ${res.pivotX},${res.pivotY}）。`,
          `Exported Sprite Sheet PNG + Atlas JSON (pivot ${res.pivotX},${res.pivotY}).`,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleExportGodotLayers = async () => {
    const params = buildExportParams()
    if (!params || busy) return
    setBusy(true)
    try {
      const blob = await exportVfxGodotLayersZip(params)
      downloadBlob(blob, `${params.fx.id.replace('/', '_')}_${viewMode}_godot_layers.zip`)
      setStatus(
        tr(
          '已导出 Godot 前后分层包 ZIP（back/front 精灵表 + JSON + 预览图）。',
          'Exported Godot Back/Front layered ZIP (back, front sheets + JSON + preview).',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleExportFramesZip = async () => {
    const params = buildExportParams()
    if (!params || busy) return
    setBusy(true)
    try {
      const blob = await exportVfxFramesZip(params)
      downloadBlob(blob, `${params.fx.id.replace('/', '_')}_${viewMode}_frames.zip`)
      setStatus(tr('已导出序列帧 PNG + Atlas JSON（ZIP）。', 'Exported PNG frames + Atlas JSON ZIP.'))
    } finally {
      setBusy(false)
    }
  }

  const handleExportGif = async () => {
    const params = buildExportParams()
    if (!params || busy) return
    setBusy(true)
    setStatus(tr('正在编码透明动态 GIF…', 'Encoding transparent animated GIF…'))
    try {
      const blob = await exportVfxGif(params)
      downloadBlob(blob, `${params.fx.id.replace('/', '_')}_${viewMode}.gif`)
      setStatus(tr('已导出透明动态 GIF。', 'Exported transparent animated GIF.'))
    } catch (err) {
      setStatus(err instanceof Error ? err.message : tr('GIF 导出失败。', 'GIF export failed.'))
    } finally {
      setBusy(false)
    }
  }

  // Hide `seed` (has button) and `topdown` (driven by top-level perspective tab)
  const optionEntries = useMemo(() => {
    if (!fx) return []
    const base = Object.entries(fx.meta.options ?? {}).filter(
      ([k]) => k !== 'seed' && k !== 'topdown',
    )
    const isActed = fx.hasAct && !disableAct
    if (!isActed && !base.some(([k]) => k === 'tempo')) {
      base.push(['tempo', 1])
    }
    return base
  }, [fx, disableAct])

  const optionGroups = useMemo(() => groupEffectOptions(optionEntries), [optionEntries])
  const focusTarget = useMemo(
    () => (focusedLayerId ? mapLayerIdToFocusTarget(focusedLayerId) : {}),
    [focusedLayerId],
  )

  const selectedPaletteName = getPaletteName(opts.palette)
  const currentPartOpts = (opts.parts as Record<string, Record<string, unknown>> | undefined) ?? {}

  const backdropLabel = (kind: string) => {
    const map: Record<string, [string, string]> = {
      dark: ['暗色', 'Dark'],
      light: ['亮色', 'Light'],
      grid: ['网格', 'Grid'],
      ground: ['地面', 'Ground'],
      sky: ['天空', 'Sky'],
      none: ['透明', 'None'],
    }
    const pair = map[kind]
    return pair ? (lang === 'zh' ? pair[0] : pair[1]) : kind
  }

  return (
    <div className="space-y-4">
      {/* Top-Level Perspective Mode Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-1 p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => handleSwitchViewMode('topdown')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'topdown'
                  ? 'bg-accent text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tr(`俯视角 / 2.5D (${topdownTotal})`, `Top-Down / 2.5D (${topdownTotal})`)}
            </button>
            <button
              type="button"
              onClick={() => handleSwitchViewMode('side')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'side'
                  ? 'bg-accent text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tr(`横版卷轴 (${sideTotal})`, `Side-Scroller (${sideTotal})`)}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="hidden text-xs text-ink-dim md:inline">
            {tr(
              `已加载 ${renderedEffects.length} / ${filteredEffects.length} · 仅视窗内渲染`,
              `Loaded ${renderedEffects.length} / ${filteredEffects.length} · Viewport only`,
            )}
          </span>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim" />
            <input
              type="search"
              value={search}
              onChange={(e) => handleChangeSearch(e.target.value)}
              placeholder={tr('搜索特效名、标签或 ID…', 'Search VFX name, tag or ID…')}
              className="w-full rounded-lg border border-line bg-surface-0 py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-dim focus:border-accent focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => handleChangeCategory('all')}
          className={`rounded-lg px-2.5 py-1 text-[13px] font-medium transition-colors ${
            category === 'all'
              ? 'bg-accent text-white'
              : 'border border-line bg-surface-1 text-ink-muted hover:text-ink'
          }`}
        >
          {tr(
            `全部分类 (${viewMode === 'topdown' ? topdownTotal : sideTotal})`,
            `All (${viewMode === 'topdown' ? topdownTotal : sideTotal})`,
          )}
        </button>
        {modeCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => handleChangeCategory(c.id)}
            className={`rounded-lg px-2.5 py-1 text-[13px] font-medium transition-colors ${
              category === c.id
                ? 'bg-accent text-white'
                : 'border border-line bg-surface-1 text-ink-muted hover:text-ink'
            }`}
          >
            {lang === 'zh' ? c.zhName : c.name} ({c.count})
          </button>
        ))}
      </div>

      {/* 4-Column Progressive Scroll Gallery */}
      {renderedEffects.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {renderedEffects.map((item) => (
              <VfxThumbTile
                key={`${viewMode}:${item.id}`}
                fx={item}
                viewMode={viewMode}
                lang={lang}
                onSelect={handleOpenEffect}
                bindTile={bindTile}
              />
            ))}
          </div>

          {hasMore && (
            <div ref={loadMoreSentinelRef} className="flex flex-col items-center gap-2 py-4">
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((n) => Math.min(filteredEffects.length, n + BATCH_STEP))
                }
                className="rounded-lg border border-line bg-surface-1 px-4 py-2 text-xs font-medium text-ink-muted hover:border-accent/50 hover:text-accent"
              >
                {tr(
                  `向下滚动自动加载，或点击加载更多（剩余 ${filteredEffects.length - renderedEffects.length} 个）`,
                  `Scroll to load more, or click (${filteredEffects.length - renderedEffects.length} remaining)`,
                )}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-1 py-16 text-center text-xs text-ink-dim">
          {tr(
            '没有匹配的技能特效，试试清空搜索词或切换筛选条件。',
            'No matching VFX found. Try clearing your search or switching filters.',
          )}
        </div>
      )}

      {/* Split-Pane Detail Modal */}
      {fx && metrics && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={fx.name}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal()
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs md:p-6"
        >
          <div className="flex h-[min(90vh,860px)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-0 shadow-2xl">
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface-1 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent-dim text-accent">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm font-bold text-ink">{fx.name}</h2>
                    <span className="rounded bg-accent-dim px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                      {viewMode === 'topdown'
                        ? tr('俯视角 / 2.5D', 'Top-Down')
                        : tr('横版卷轴', 'Side-Scroller')}
                    </span>
                    <span className="hidden rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-dim sm:inline">
                      {fx.id}
                    </span>
                  </div>
                  <p className="truncate text-xs text-ink-muted">{fx.meta.desc}</p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {filteredEffects.length > 1 && currentIndex >= 0 && (
                  <div className="mr-1 hidden items-center gap-1 sm:flex">
                    <button
                      type="button"
                      onClick={() => handleStepEffect(-1)}
                      className="rounded-lg border border-line bg-surface-0 p-1.5 text-ink-muted hover:border-accent/50 hover:text-ink"
                      title={tr('上一个特效 (←)', 'Previous (←)')}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-[48px] text-center font-mono text-[11px] text-ink-dim">
                      {currentIndex + 1}/{filteredEffects.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStepEffect(1)}
                      className="rounded-lg border border-line bg-surface-0 p-1.5 text-ink-muted hover:border-accent/50 hover:text-ink"
                      title={tr('下一个特效 (→)', 'Next (→)')}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="rounded-lg border border-line bg-surface-0 p-1.5 text-ink-muted hover:border-line-strong hover:text-ink"
                  title={tr('关闭 (Esc)', 'Close (Esc)')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Body: Left Fixed Stage + Right Independent Scrollable Params */}
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1.15fr_420px]">
              {/* Left Pane */}
              <div className="flex min-h-0 flex-col gap-3 border-b border-line bg-surface-1/50 p-4 lg:overflow-y-auto lg:border-r lg:border-b-0">
                <div className="space-y-3">
                  {/* Stage Mode Switcher: Live Animation vs Sprite Sheet vs Layer Breakdown */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 rounded-lg bg-surface-2 p-0.5">
                      <button
                        type="button"
                        onClick={() => setStageTab('anim')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          stageTab === 'anim'
                            ? 'bg-accent text-white shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{tr('动画预览', 'Animation')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStageTab('sheet')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          stageTab === 'sheet'
                            ? 'bg-accent text-white shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>{tr('精灵表预览', 'Sprite Sheet')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStageTab('layers')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          stageTab === 'layers'
                            ? 'bg-accent text-white shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>{tr('图层拆解', 'Layers')}</span>
                      </button>
                    </div>
                    <span className="font-mono text-[11px] text-ink-dim">
                      {stageTab === 'sheet' && sheetPreview
                        ? `${sheetPreview.cols}×${sheetPreview.rows} · ${sheetPreview.frameW}×${sheetPreview.frameH}px`
                        : stageTab === 'layers' && layerBreakdown
                          ? tr(
                              `共 ${layerBreakdown.layers.length} 个图层 · 同步帧 F${String(frameIndex + 1).padStart(2, '0')}`,
                              `${layerBreakdown.layers.length} layers · Frame F${String(frameIndex + 1).padStart(2, '0')}`,
                            )
                          : `${metrics.frames}f @ ${outFps}fps`}
                    </span>
                  </div>

                  {/* Unified Fixed-Aspect Stage (identical height across Animation, Sprite Sheet & Layers tabs) */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-line bg-zinc-950">
                    {/* Live Pixel Canvas Stage (kept mounted so player state persists across tabs) */}
                    <div
                      className={
                        stageTab === 'anim'
                          ? 'relative flex h-full w-full items-center justify-center'
                          : 'hidden'
                      }
                      style={
                        bg === 'none'
                          ? {
                              backgroundImage:
                                'repeating-conic-gradient(#27272a 0% 25%, #18181b 0% 50%)',
                              backgroundSize: '16px 16px',
                            }
                          : { backgroundColor: '#09090b' }
                      }
                    >
                      <canvas
                        ref={stageCanvasRef}
                        className="h-full w-full object-contain"
                        style={{ imageRendering: 'pixelated' }}
                      />
                      <div className="pointer-events-none absolute right-2.5 bottom-2 rounded bg-black/70 px-2 py-0.5 font-mono text-[11px] text-zinc-200">
                        {metrics.duration.toFixed(2)}s · {metrics.frames}f @ {outFps}fps ·{' '}
                        {metrics.width}×{metrics.height}px
                      </div>
                    </div>

                    {/* Sprite Sheet Preview Stage (fills the exact same aspect box) */}
                    {stageTab === 'sheet' && sheetPreview && (
                      <div className="flex h-full w-full flex-col">
                        <div
                          className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3"
                          style={{
                            backgroundImage:
                              'repeating-conic-gradient(#27272a 0% 25%, #18181b 0% 50%)',
                            backgroundSize: '16px 16px',
                          }}
                        >
                          <img
                            src={sheetPreview.dataUrl}
                            alt={`${fx.name} sprite sheet`}
                            className="max-h-full max-w-full object-contain"
                            style={{ imageRendering: 'pixelated' }}
                          />
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-line bg-surface-1 px-3 py-1 font-mono text-[11px] text-ink-muted">
                          <span className="truncate">
                            {tr(
                              `共 ${sheetPreview.frameCount} 帧 · ${sheetPreview.cols}×${sheetPreview.rows} · 单帧 ${sheetPreview.frameW}×${sheetPreview.frameH}px`,
                              `${sheetPreview.frameCount}f · ${sheetPreview.cols}×${sheetPreview.rows} · ${sheetPreview.frameW}×${sheetPreview.frameH}px`,
                            )}
                          </span>
                          <span className="truncate text-ink-dim">
                            {sheetPreview.sheetW}×{sheetPreview.sheetH}px · Pivot (
                            {sheetPreview.pivotX}, {sheetPreview.pivotY}) · Godot (
                            {sheetPreview.godotOffsetX}, {sheetPreview.godotOffsetY})
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Layer Breakdown Stage (synchronized multi-layer grid + per-layer sheet export) */}
                    {stageTab === 'layers' && !layerBreakdown && (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface-0 text-xs text-ink-dim">
                        <Layers className="h-5 w-5 animate-pulse text-accent" />
                        <span>{tr('正在拆解图层…', 'Splitting layers…')}</span>
                      </div>
                    )}
                    {stageTab === 'layers' && layerBreakdown && (
                      <div className="relative flex h-full w-full flex-col bg-surface-0">
                        {layersLoading && (
                          <div className="pointer-events-none absolute top-2 right-2 z-10 rounded-md bg-black/75 px-2 py-0.5 text-[11px] text-zinc-200">
                            {tr('更新中…', 'Updating…')}
                          </div>
                        )}
                        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
                          <div
                            className={`grid gap-2 ${
                              layerBreakdown.layers.length <= 2
                                ? 'grid-cols-2'
                                : 'grid-cols-2 sm:grid-cols-3'
                            }`}
                          >
                            {layerBreakdown.layers.map((layer) => {
                              const isSelected = focusedLayerId === layer.id
                              return (
                                <div
                                  key={layer.id}
                                  onClick={() =>
                                    setFocusedLayerId((prev) =>
                                      prev === layer.id ? null : layer.id,
                                    )
                                  }
                                  className={`flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-surface-1 transition-colors ${
                                    isSelected
                                      ? 'border-accent ring-1 ring-accent/50'
                                      : 'border-line hover:border-accent/50'
                                  }`}
                                >
                                  <div
                                    className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden p-1"
                                    style={{
                                      backgroundImage:
                                        'repeating-conic-gradient(#27272a 0% 25%, #18181b 0% 50%)',
                                      backgroundSize: '12px 12px',
                                    }}
                                  >
                                    <VfxLayerPreviewCanvas
                                      shots={layer.shots}
                                      frameIndex={frameIndex}
                                      frameTotal={frameTotal}
                                    />
                                    <span className="pointer-events-none absolute top-1 left-1 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                                      {layer.badge}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1 border-t border-line px-2 py-1">
                                    <span
                                      className="truncate text-[11px] font-medium text-ink"
                                      title={lang === 'zh' ? layer.labelZh : layer.labelEn}
                                    >
                                      {lang === 'zh' ? layer.labelZh : layer.labelEn}
                                    </span>
                                    <div className="flex shrink-0 items-center gap-1">
                                      {(layer.id.startsWith('opt_') ||
                                        layer.id.startsWith('part_')) && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            handleDisableLayer(layer)
                                          }}
                                          className="rounded border border-line bg-surface-0 p-1 text-ink-muted hover:border-red-400/60 hover:text-red-500"
                                          title={tr(
                                            `关闭「${layer.labelZh}」图层`,
                                            `Hide "${layer.labelEn}" layer`,
                                          )}
                                        >
                                          <EyeOff className="h-3 w-3" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          void handleExportSingleLayer(layer)
                                        }}
                                        className="rounded border border-line bg-surface-0 p-1 text-ink-muted hover:border-accent/60 hover:text-accent disabled:opacity-40"
                                        title={tr(
                                          `导出「${layer.labelZh}」精灵表 PNG`,
                                          `Export "${layer.labelEn}" Sprite Sheet PNG`,
                                        )}
                                      >
                                        <Download className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line bg-surface-1 px-3 py-1 text-[11px] text-ink-dim">
                          {focusedLayer ? (
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="truncate text-ink">
                                {tr(
                                  `已选：${focusedLayer.labelZh}`,
                                  `Selected: ${focusedLayer.labelEn}`,
                                )}
                              </span>
                              {(focusedLayer.id.startsWith('opt_') ||
                                focusedLayer.id.startsWith('part_')) && (
                                <button
                                  type="button"
                                  onClick={() => handleDisableLayer(focusedLayer)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded border border-line bg-surface-0 px-1.5 py-0.5 text-[11px] text-ink-muted hover:border-red-400/60 hover:text-red-500"
                                >
                                  <EyeOff className="h-3 w-3" />
                                  <span>{tr('关闭该层', 'Hide Layer')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setFocusedLayerId(null)}
                                className="inline-flex shrink-0 items-center gap-0.5 rounded border border-line bg-surface-0 px-1.5 py-0.5 text-[11px] text-ink-muted hover:border-accent/50 hover:text-ink"
                              >
                                <X className="h-3 w-3" />
                                <span>{tr('取消选中', 'Clear')}</span>
                              </button>
                            </div>
                          ) : (
                            <span className="truncate">
                              {layerBreakdown.layers.length > 1
                                ? tr(
                                    '点击图层卡片可联动右侧参数，可同步逐帧查看、隐藏或单独导出 PNG',
                                    'Click any layer to focus its params; scrub, hide, or export layers individually',
                                  )
                                : tr(
                                    '当前特效为单一整体绘制，无可拆分附加层或前后分层',
                                    'This effect renders as a single unified layer with no separate sub-layers',
                                  )}
                            </span>
                          )}
                          <span className="shrink-0 font-mono">
                            {layerBreakdown.layout.cellW}×{layerBreakdown.layout.cellH}px
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Frame Scrubber + Playback Toolbar */}
                  <div className="space-y-2.5 rounded-xl border border-line bg-surface-1 p-3">
                    {/* Single-frame stepper & scrubber */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStepFrame(-1)}
                        className="rounded-md border border-line bg-surface-0 p-1 text-ink-muted hover:border-accent/50 hover:text-ink"
                        title={tr('上一帧', 'Previous frame')}
                      >
                        <SkipBack className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, frameTotal - 1)}
                        step={1}
                        value={Math.min(frameIndex, Math.max(0, frameTotal - 1))}
                        onChange={(e) => handleScrubFrame(Number(e.target.value))}
                        className="flex-1"
                        aria-label={tr('帧进度条', 'Frame scrubber')}
                      />
                      <button
                        type="button"
                        onClick={() => handleStepFrame(1)}
                        className="rounded-md border border-line bg-surface-0 p-1 text-ink-muted hover:border-accent/50 hover:text-ink"
                        title={tr('下一帧', 'Next frame')}
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-16 shrink-0 text-right font-mono text-[11px] text-ink-dim">
                        F {String(frameIndex + 1).padStart(2, '0')}/{String(frameTotal).padStart(2, '0')}
                      </span>
                    </div>

                    {/* Transport & toggles */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPlaying((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-white hover:bg-accent-hover"
                        >
                          {playing ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>{playing ? tr('暂停', 'Pause') : tr('播放', 'Play')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlaying(true)
                            setReplayNonce((n) => n + 1)
                          }}
                          className="rounded-lg border border-line bg-surface-0 p-1.5 text-ink-muted hover:text-ink"
                          title={tr('重播', 'Replay')}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>

                        <span className="mx-0.5 h-4 w-px bg-line" />

                        {[0.25, 0.5, 1].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSpeed(s)}
                            className={`rounded-md border px-2 py-1 font-mono text-xs ${
                              speed === s
                                ? 'border-accent bg-accent text-white'
                                : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                            }`}
                          >
                            {s}×
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setFlip((v) => !v)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                            flip
                              ? 'border-accent bg-accent-dim text-accent'
                              : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                          }`}
                        >
                          <FlipHorizontal2 className="h-3.5 w-3.5" />
                          <span>{tr('镜像', 'Flip')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpts((prev) => ({
                              ...prev,
                              seed: 1 + Math.floor(Math.random() * 9999),
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-0 px-2 py-1 text-xs text-ink-muted hover:text-ink"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                          <span>{tr('种子', 'Seed')}</span>
                        </button>

                        {(fx.meta.actor || (fx.hasAct && !disableAct)) && (
                          <button
                            type="button"
                            onClick={() => setShowActor((v) => !v)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                              showActor
                                ? 'border-accent bg-accent-dim text-accent'
                                : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                            }`}
                          >
                            <User className="h-3.5 w-3.5" />
                            <span>{tr('角色', 'Actor')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Top-Down 8-Direction Angle Selector */}
                    {viewMode === 'topdown' && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-line pt-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-dim">
                          <Compass className="h-3.5 w-3.5 text-accent" />
                          <span>{tr('施法朝向', 'Direction')}</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {VFX_ANGLE_PRESETS.map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              onClick={() => setAngleDeg(deg)}
                              className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                                angleDeg === deg
                                  ? 'border-accent bg-accent text-white'
                                  : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                              }`}
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Backdrop & Custom Sprite Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="mr-1 text-[11px] text-ink-dim">
                          {tr('背景', 'Bg')}
                        </span>
                        {VFX_BACKDROPS.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setBg(b)}
                            className={`rounded border px-2 py-0.5 text-[11px] ${
                              bg === b
                                ? 'border-accent bg-accent text-white'
                                : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                            }`}
                          >
                            {backdropLabel(b)}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1">
                        <input
                          ref={actorFileInputRef}
                          type="file"
                          accept="image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadCustomActor(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => actorFileInputRef.current?.click()}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                            useCustomActor && customActor
                              ? 'border-accent bg-accent-dim text-accent'
                              : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                          }`}
                        >
                          <Upload className="h-3 w-3" />
                          <span className="max-w-[110px] truncate">
                            {customActorName ?? tr('上传角色 PNG', 'Custom Sprite')}
                          </span>
                        </button>
                        {customActor && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomActor(null)
                              setCustomActorName(null)
                              setUseCustomActor(false)
                            }}
                            className="rounded border border-line bg-surface-0 p-0.5 text-ink-dim hover:text-ink"
                            title={tr('移除自定义角色', 'Clear custom sprite')}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Export Bar */}
                <div className="space-y-2 rounded-xl border border-line bg-surface-1 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <span className="mr-0.5 text-xs font-medium text-ink-muted">FPS</span>
                      {VFX_FPS_CHOICES.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setOutFps(f)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-xs ${
                            outFps === f
                              ? 'border-accent bg-accent text-white'
                              : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-ink-muted">{tr('画布尺寸', 'Frame Size')}</span>
                      <div className="relative">
                        <select
                          value={sizeMode}
                          onChange={(e) => setSizeMode(e.target.value as VfxExportSizeMode)}
                          className="appearance-none rounded-md border border-line bg-surface-0 py-0.5 pr-7 pl-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                        >
                          <option value="trim">{tr('自动裁剪留白', 'Auto-trim')}</option>
                          <option value="native">{tr('原始画布', 'Native')}</option>
                          <option value="64">64×64</option>
                          <option value="96">96×96</option>
                          <option value="128">128×128</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim" />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportSheetPng()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{tr('精灵表 PNG', 'Sheet PNG')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportSheetWithJson()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent-dim px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/15 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{tr('PNG + JSON', 'PNG + JSON')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportGodotLayers()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-0 px-3 py-2 text-xs font-semibold text-ink hover:border-accent/60 hover:text-accent disabled:opacity-40"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>{tr('Godot 分层 ZIP', 'Godot Layers')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportFramesZip()}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-surface-0 px-2.5 py-2 text-xs font-medium text-ink-muted hover:border-accent/50 hover:text-ink disabled:opacity-40"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{tr('序列帧', 'Frames')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportGif()}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-surface-0 px-2.5 py-2 text-xs font-medium text-ink-muted hover:border-accent/50 hover:text-ink disabled:opacity-40"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>GIF</span>
                    </button>
                  </div>

                  <p
                    role="status"
                    title={status ?? undefined}
                    className={`flex h-7 items-center truncate rounded-lg px-2.5 text-xs ${
                      status ? 'bg-surface-0 text-ink-muted' : 'text-transparent select-none'
                    }`}
                  >
                    {status ?? '\u00A0'}
                  </p>
                </div>
              </div>

              {/* Right Pane: Independently Scrollable Parameters */}
              <div className="min-h-0 space-y-3 overflow-y-auto p-4">
                <ControlCard
                  step="1"
                  title={tr('预设方案与保存', 'Preset Scheme & Storage')}
                  subtitle={
                    viewMode === 'topdown'
                      ? tr('切换默认 / 推荐 / 本地保存方案（俯视角独立存储）', 'Switch Default / Recommended / Saved (Top-Down space)')
                      : tr('切换默认 / 本地保存方案（横版卷轴独立存储）', 'Switch Default / Saved (Side-Scroller space)')
                  }
                >
                  <div className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchPresetScheme('default')}
                      className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                        presetScheme === 'default'
                          ? 'bg-accent text-white shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {tr('默认参数', 'Default')}
                    </button>
                    {viewMode === 'topdown' && fx.hasPreset && (
                      <button
                        type="button"
                        onClick={() => handleSwitchPresetScheme('recommended')}
                        className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                          presetScheme === 'recommended'
                            ? 'bg-amber-500 text-zinc-950 shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {tr('推荐预设', 'Recommended')}
                      </button>
                    )}
                    {hasSavedConfig && (
                      <button
                        type="button"
                        onClick={() => handleSwitchPresetScheme('saved')}
                        className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                          presetScheme === 'saved'
                            ? 'bg-accent text-white shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {tr('我的保存', 'My Saved')}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleSaveLocalConfig}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-surface-0 px-2.5 py-1.5 text-xs font-medium text-ink hover:border-accent/50 hover:text-accent"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{tr('保存为我的方案', 'Save Mine')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDefault}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-surface-0 px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{tr('恢复默认', 'Reset')}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyConfigJson()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong bg-surface-0 px-2.5 py-1 text-[12px] text-ink-muted hover:border-accent/50 hover:text-accent"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{tr('复制当前参数 JSON', 'Copy Config JSON')}</span>
                  </button>
                </ControlCard>

                <ControlCard
                  step="2"
                  title={tr('色板与特效参数', 'Palette & Effect Options')}
                  subtitle={tr('调整时左侧特效实时同步预览', 'Live preview stays visible while tuning')}
                >
                  <FieldRow label={tr('换色色板', 'Color Palette')}>
                    <div className="relative">
                      <select
                        value={selectedPaletteName}
                        onChange={(e) => {
                          const name = e.target.value
                          setOpts((prev) => {
                            const next = { ...prev }
                            const found = VFX_PALETTES.find((p) => p.name === name)
                            if (found) next.palette = found.colors
                            else delete next.palette
                            return next
                          })
                        }}
                        className="w-full appearance-none rounded-md border border-line bg-surface-0 py-1.5 pr-8 pl-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                      >
                        <option value="">{tr('默认原色', 'Original Palette')}</option>
                        {VFX_PALETTES.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim" />
                    </div>
                    {selectedPaletteName && (
                      <div className="mt-1.5 flex h-3 overflow-hidden rounded border border-line">
                        {VFX_PALETTES.find((p) => p.name === selectedPaletteName)?.colors.map(
                          (hex, i) => (
                            <span
                              key={`${hex}-${i}`}
                              className="flex-1"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ),
                        )}
                      </div>
                    )}
                  </FieldRow>

                  {optionGroups.length > 0 && (
                    <div className="space-y-2.5 border-t border-line pt-2.5">
                      {optionGroups.map((group) => {
                        const isFocused = focusTarget.optionGroup === group.id
                        const hasMaster = group.masterKey !== undefined
                        const masterOn = hasMaster
                          ? Boolean(opts[group.masterKey!] ?? group.masterDef)
                          : true
                        const masterHint = hasMaster
                          ? getOptionHint(fx, group.masterKey!, lang)
                          : ''
                        const showGroupBox = optionGroups.length > 1 || group.id !== 'core'

                        const renderOptionRow = ([key, def]: [string, unknown]) => {
                          const hint = getOptionHint(fx, key, lang)
                          if (typeof def === 'boolean') {
                            const cur = Boolean(opts[key] ?? def)
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-between gap-2"
                                title={hint}
                              >
                                <div className="min-w-0">
                                  <div className="font-mono text-xs font-medium text-ink">{key}</div>
                                  {hint && (
                                    <div className="truncate text-[11px] text-ink-dim">{hint}</div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setOptionValue(key, !cur, def)}
                                  className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    cur
                                      ? 'border-accent bg-accent text-white'
                                      : 'border-line bg-surface-0 text-ink-muted'
                                  }`}
                                >
                                  {cur ? tr('开启', 'ON') : tr('关闭', 'OFF')}
                                </button>
                              </div>
                            )
                          }

                          if (
                            typeof def === 'number' &&
                            (key === 'tempo' || (key === 'size' && def <= 1.25))
                          ) {
                            const cur = Number(opts[key] ?? def)
                            const [min, max, step] =
                              key === 'tempo' ? [0.5, 2.5, 0.05] : [0.4, 1.6, 0.05]
                            return (
                              <div key={key} className="space-y-1" title={hint}>
                                <FieldRow label={key} value={cur.toFixed(2)}>
                                  <input
                                    type="range"
                                    min={min}
                                    max={max}
                                    step={step}
                                    value={cur}
                                    onChange={(e) =>
                                      setOptionValue(key, Number(e.target.value), def)
                                    }
                                    className="w-full"
                                  />
                                </FieldRow>
                                {hint && (
                                  <div className="truncate text-[11px] text-ink-dim">{hint}</div>
                                )}
                              </div>
                            )
                          }

                          if (typeof def === 'number') {
                            const cur = Number(opts[key] ?? def)
                            const step = Number.isInteger(def) && Math.abs(def) >= 2 ? 1 : 0.05
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-between gap-2"
                                title={hint}
                              >
                                <div className="min-w-0">
                                  <div className="font-mono text-xs font-medium text-ink">{key}</div>
                                  {hint && (
                                    <div className="truncate text-[11px] text-ink-dim">{hint}</div>
                                  )}
                                </div>
                                <input
                                  type="number"
                                  step={step}
                                  value={cur}
                                  onChange={(e) => {
                                    const v = Number(e.target.value)
                                    if (Number.isFinite(v)) setOptionValue(key, v, def)
                                  }}
                                  className="w-20 shrink-0 rounded-md border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                                />
                              </div>
                            )
                          }

                          if (isHexColor(def)) {
                            const cur = isHexColor(opts[key]) ? opts[key] : def
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-between gap-2"
                                title={hint}
                              >
                                <div className="min-w-0">
                                  <div className="font-mono text-xs font-medium text-ink">{key}</div>
                                  {hint && (
                                    <div className="truncate text-[11px] text-ink-dim">{hint}</div>
                                  )}
                                </div>
                                <input
                                  type="color"
                                  value={cur}
                                  onChange={(e) => setOptionValue(key, e.target.value, def)}
                                  className="h-7 w-12 shrink-0 cursor-pointer rounded border border-line bg-surface-0 p-0.5"
                                />
                              </div>
                            )
                          }

                          return null
                        }

                        if (!showGroupBox) {
                          return (
                            <div key={group.id} className="space-y-2.5">
                              {group.entries.map(renderOptionRow)}
                            </div>
                          )
                        }

                        return (
                          <div
                            key={group.id}
                            className={`space-y-2 rounded-lg border p-2.5 transition-colors ${
                              isFocused
                                ? 'border-accent bg-accent-dim/35 ring-1 ring-accent/40'
                                : 'border-line bg-surface-0/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[12px] font-semibold text-ink">
                                    {lang === 'zh' ? group.labelZh : group.labelEn}
                                  </span>
                                  {hasMaster && (
                                    <span className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[10px] text-ink-dim">
                                      {group.masterKey}
                                    </span>
                                  )}
                                </div>
                                {masterHint && (
                                  <div className="truncate text-[11px] text-ink-dim">
                                    {masterHint}
                                  </div>
                                )}
                              </div>
                              {hasMaster && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOptionValue(group.masterKey!, !masterOn, group.masterDef)
                                  }
                                  className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    masterOn
                                      ? 'border-accent bg-accent text-white'
                                      : 'border-line bg-surface-0 text-ink-muted'
                                  }`}
                                >
                                  {masterOn ? tr('开启', 'ON') : tr('关闭', 'OFF')}
                                </button>
                              )}
                            </div>

                            {group.entries.length > 0 && (
                              <div
                                className={`space-y-2 border-t border-line/70 pt-2 transition-opacity ${
                                  masterOn ? 'opacity-100' : 'opacity-45'
                                }`}
                              >
                                {group.entries.map(renderOptionRow)}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {fx.partGroupKeys.length > 0 && (
                    <div className="space-y-2.5 border-t border-line pt-2.5">
                      <div className="text-[12px] font-semibold text-ink-muted">
                        {tr('粒子层微调', 'Particle Layers')}
                      </div>
                      {fx.partGroupKeys.map((g) => {
                        const gCfg = currentPartOpts[g] ?? {}
                        const isOn = gCfg.on !== false
                        const amount = Number(gCfg.amount ?? 1)
                        const life = Number(gCfg.life ?? 1)
                        const isPartFocused = focusTarget.partGroup === g
                        return (
                          <div
                            key={g}
                            className={`space-y-1.5 rounded-lg border p-2 transition-colors ${
                              isPartFocused
                                ? 'border-accent bg-accent-dim/35 ring-1 ring-accent/40'
                                : 'border-line bg-surface-0'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-xs font-semibold text-ink">
                                {g}{' '}
                                <span className="font-sans text-[11px] font-normal text-ink-dim">
                                  {getPartGroupDescription(g, lang)}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setPartValue(g, 'on', !isOn, true)}
                                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                  isOn ? 'bg-accent text-white' : 'bg-surface-2 text-ink-dim'
                                }`}
                              >
                                {isOn ? tr('开启', 'ON') : tr('关闭', 'OFF')}
                              </button>
                            </div>
                            {isOn && (
                              <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-0.5">
                                  <div className="flex justify-between font-mono text-[11px] text-ink-dim">
                                    <span>{tr('数量', 'Amount')}</span>
                                    <span>{amount.toFixed(2)}×</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={0}
                                    max={2}
                                    step={0.05}
                                    value={amount}
                                    onChange={(e) =>
                                      setPartValue(g, 'amount', Number(e.target.value), 1)
                                    }
                                    className="w-full"
                                  />
                                </label>
                                <label className="space-y-0.5">
                                  <div className="flex justify-between font-mono text-[11px] text-ink-dim">
                                    <span>{tr('寿命', 'Life')}</span>
                                    <span>{life.toFixed(2)}×</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={0.25}
                                    max={2.5}
                                    step={0.05}
                                    value={life}
                                    onChange={(e) =>
                                      setPartValue(g, 'life', Number(e.target.value), 1)
                                    }
                                    className="w-full"
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </ControlCard>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
