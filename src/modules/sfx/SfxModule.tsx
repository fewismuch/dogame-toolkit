import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  Download,
  Play,
  Search,
  Shuffle,
  Star,
  Volume2,
} from 'lucide-react'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import { downloadBlob } from '../../core/imageUtils.ts'
import { useI18n } from '../../core/i18n.tsx'
import { useTheme } from '../../core/theme.tsx'
import {
  PLINK_CATEGORIES,
  PLINK_SOUNDS,
  SONIC_GROUPS,
  SONIC_SOUNDS,
  captureSonicSamples,
  exportPlinkBatchZip,
  exportPlinkTakesZip,
  measurePeakDb,
  playPcmSamples,
  playSonicPreview,
  renderPlinkSamples,
  samplesToWavBlob,
} from '../../lib/sfxEngine.ts'

type SoundBank = 'game' | 'ui'

interface RenderedPreview {
  samples: Float32Array
  sampleRate: number
  durationMs: number
  peakDb: number
}

export function SfxModule() {
  const { lang, tr } = useI18n()
  const { theme } = useTheme()
  const [bank, setBank] = useState<SoundBank>('game')
  const [search, setSearch] = useState('')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set())

  // Game SFX (plinkfx) state
  const [plinkCat, setPlinkCat] = useState<string>('all')
  const [selectedPlink, setSelectedPlink] = useState<string>(PLINK_SOUNDS[0]?.name ?? 'coin')
  const [variant, setVariant] = useState(0)
  const [plinkSemitones, setPlinkSemitones] = useState(0)
  const [durationScale, setDurationScale] = useState(1)
  const [volume, setVolume] = useState(1)

  // UI Material SFX (sonic-flow) state
  const [sonicGroup, setSonicGroup] = useState<string>('核心交互')
  const [selectedSonic, setSelectedSonic] = useState<string>(SONIC_SOUNDS[0]?.name ?? 'click')
  const [sonicSemitones, setSonicSemitones] = useState(0)
  const [sonicEmphasis, setSonicEmphasis] = useState<'subtle' | 'normal' | 'strong'>('normal')
  const [sonicDirection, setSonicDirection] = useState<'forward' | 'back'>('forward')
  const [sonicInput, setSonicInput] = useState<'mouse' | 'touch' | 'pen' | 'keyboard'>('mouse')

  // Waveform & export status
  const waveCanvasRef = useRef<HTMLCanvasElement>(null)
  const [sonicPreview, setSonicPreview] = useState<RenderedPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  // Filtered lists
  const filteredPlink = useMemo(() => {
    const q = search.trim().toLowerCase()
    return PLINK_SOUNDS.filter((item) => {
      if (onlyFavorites && !favorites.has(`game:${item.name}`)) return false
      if (plinkCat !== 'all' && item.cat !== plinkCat) return false
      if (!q) return true
      return item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q)
    })
  }, [search, onlyFavorites, favorites, plinkCat])

  const filteredSonic = useMemo(() => {
    const q = search.trim().toLowerCase()
    return SONIC_SOUNDS.filter((item) => {
      if (onlyFavorites && !favorites.has(`ui:${item.name}`)) return false
      if (sonicGroup !== '全部' && item.group !== sonicGroup) return false
      if (!q) return true
      return item.name.toLowerCase().includes(q)
    })
  }, [search, onlyFavorites, favorites, sonicGroup])

  // Synchronously render selected Plinkfx sound for instant waveform & WAV export
  const plinkPreview = useMemo<RenderedPreview | null>(() => {
    if (bank !== 'game') return null
    try {
      const { samples, sampleRate } = renderPlinkSamples(selectedPlink, {
        variant,
        semitones: plinkSemitones,
        durationScale,
      })
      return {
        samples,
        sampleRate,
        durationMs: Math.round((samples.length / sampleRate) * 1000),
        peakDb: measurePeakDb(samples),
      }
    } catch {
      return null
    }
  }, [bank, selectedPlink, variant, plinkSemitones, durationScale])

  const activePreview = bank === 'game' ? plinkPreview : sonicPreview

  // Draw waveform onto canvas whenever activePreview or theme updates
  useEffect(() => {
    const canvas = waveCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)

    // Center axis line
    ctx.strokeStyle = theme === 'dark' ? '#334155' : '#cbd5e1'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()

    if (!activePreview || !activePreview.samples.length) return

    const { samples } = activePreview
    const step = Math.max(1, Math.floor(samples.length / w))
    ctx.fillStyle = theme === 'dark' ? '#818cf8' : '#4f46e5'
    for (let x = 0; x < w; x++) {
      const start = x * step
      let min = 1
      let max = -1
      for (let j = 0; j < step && start + j < samples.length; j++) {
        const v = samples[start + j]
        if (v < min) min = v
        if (v > max) max = v
      }
      const yTop = ((1 - Math.max(-1, Math.min(1, max))) * h) / 2
      const yBottom = ((1 - Math.max(-1, Math.min(1, min))) * h) / 2
      ctx.fillRect(x, yTop, 1, Math.max(1.5, yBottom - yTop))
    }
  }, [activePreview, theme])

  const toggleFavorite = (key: string) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleSelectPlink = useCallback(
    (name: string, nextVariant = variant) => {
      setSelectedPlink(name)
      const { samples, sampleRate } = renderPlinkSamples(name, {
        variant: nextVariant,
        semitones: plinkSemitones,
        durationScale,
      })
      playPcmSamples(samples, sampleRate, volume)
    },
    [variant, plinkSemitones, durationScale, volume],
  )

  const handlePlayCurrentPlink = () => {
    if (!plinkPreview) return
    playPcmSamples(plinkPreview.samples, plinkPreview.sampleRate, volume)
  }

  const handleExportPlinkWav = (name = selectedPlink) => {
    const { samples, sampleRate } = renderPlinkSamples(name, {
      variant,
      semitones: plinkSemitones,
      durationScale,
    })
    downloadBlob(samplesToWavBlob(samples, sampleRate), `${name}_take${variant + 1}.wav`)
    setStatus(
      tr(
        `已导出 WAV：${name}_take${variant + 1}.wav（44.1kHz 16-bit PCM）。`,
        `Exported WAV: ${name}_take${variant + 1}.wav (44.1kHz 16-bit PCM).`,
      ),
    )
  }

  const handleExportPlinkTakes = async () => {
    if (busy) return
    setBusy(true)
    try {
      const blob = await exportPlinkTakesZip(selectedPlink, {
        semitones: plinkSemitones,
        durationScale,
      })
      downloadBlob(blob, `${selectedPlink}_4takes_wav.zip`)
      setStatus(
        tr(
          `已打包导出 ${selectedPlink} 的 4 个变体 WAV（ZIP）。`,
          `Exported 4 WAV takes for ${selectedPlink} (ZIP).`,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleExportFavoritePlinkZip = async () => {
    const favGameNames = Array.from(favorites)
      .filter((k) => k.startsWith('game:'))
      .map((k) => k.slice(5))
    if (!favGameNames.length || busy) return
    setBusy(true)
    try {
      const blob = await exportPlinkBatchZip(favGameNames, {
        variant,
        semitones: plinkSemitones,
        durationScale,
      })
      downloadBlob(blob, `dogame_sfx_favorites_${favGameNames.length}.zip`)
      setStatus(
        tr(
          `已批量打包导出 ${favGameNames.length} 个收藏的游戏音效 WAV。`,
          `Exported ${favGameNames.length} favorited game SFX as WAV ZIP.`,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleSelectSonic = (name: string) => {
    setSelectedSonic(name)
    playSonicPreview(name, {
      semitones: sonicSemitones,
      volume,
      emphasis: sonicEmphasis,
      direction: sonicDirection,
      input: sonicInput,
    })
  }

  const handleCaptureAndExportSonic = async (name = selectedSonic, download = true) => {
    if (busy) return
    setBusy(true)
    setStatus(tr(`正在实时录制并编码 ${name}.wav…`, `Recording and encoding ${name}.wav…`))
    try {
      const { samples, sampleRate } = await captureSonicSamples(name, {
        semitones: sonicSemitones,
        volume,
        emphasis: sonicEmphasis,
        direction: sonicDirection,
        input: sonicInput,
      })
      const preview: RenderedPreview = {
        samples,
        sampleRate,
        durationMs: Math.round((samples.length / sampleRate) * 1000),
        peakDb: measurePeakDb(samples),
      }
      setSonicPreview(preview)
      if (download) {
        downloadBlob(samplesToWavBlob(samples, sampleRate), `ui_${name}.wav`)
        setStatus(
          tr(
            `已导出 UI 音效 WAV：ui_${name}.wav（${preview.durationMs} ms）。`,
            `Exported UI WAV: ui_${name}.wav (${preview.durationMs} ms).`,
          ),
        )
      } else {
        setStatus(
          tr(
            `已捕获 ${name} 波形（${preview.durationMs} ms），可直接点击导出 WAV。`,
            `Captured waveform for ${name} (${preview.durationMs} ms). Ready to export WAV.`,
          ),
        )
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : tr('WAV 录制失败。', 'WAV capture failed.'))
    } finally {
      setBusy(false)
    }
  }

  const selectedPlinkInfo = useMemo(
    () => PLINK_SOUNDS.find((s) => s.name === selectedPlink),
    [selectedPlink],
  )

  const favGameCount = useMemo(
    () => Array.from(favorites).filter((k) => k.startsWith('game:')).length,
    [favorites],
  )

  const defaultStatus = tr(
    '点击任意音效卡片即可试听并查看波形，支持导出 16-bit PCM WAV。',
    'Click any sound card to audition and inspect its waveform. Exports 16-bit PCM WAV.',
  )

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px] items-start">
      {/* Left: Unified Sound Browser */}
      <div className="space-y-4">
        {/* Bank Switcher + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-1 p-3 shadow-xs">
          <div className="flex items-center gap-1 rounded-lg bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setBank('game')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                bank === 'game' ? 'bg-accent text-white shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tr(`游戏反馈音效 (${PLINK_SOUNDS.length})`, `Game SFX (${PLINK_SOUNDS.length})`)}
            </button>
            <button
              type="button"
              onClick={() => setBank('ui')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                bank === 'ui' ? 'bg-accent text-white shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tr(`UI 材质音效 (${SONIC_SOUNDS.length})`, `UI Material SFX (${SONIC_SOUNDS.length})`)}
            </button>
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                onlyFavorites
                  ? 'border-accent bg-accent-dim text-accent'
                  : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${onlyFavorites ? 'fill-current' : ''}`} />
              <span>{tr(`收藏 (${favorites.size})`, `Favorites (${favorites.size})`)}</span>
            </button>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('搜索音效名称或描述…', 'Search sound name or description…')}
                className="w-full rounded-lg border border-line bg-surface-0 py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-dim focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Category Pills */}
        {bank === 'game' ? (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setPlinkCat('all')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                plinkCat === 'all'
                  ? 'bg-accent text-white'
                  : 'border border-line bg-surface-1 text-ink-muted hover:text-ink'
              }`}
            >
              {tr(`全部 (${PLINK_SOUNDS.length})`, `All (${PLINK_SOUNDS.length})`)}
            </button>
            {PLINK_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setPlinkCat(cat.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  plinkCat === cat.id
                    ? 'bg-accent text-white'
                    : 'border border-line bg-surface-1 text-ink-muted hover:text-ink'
                }`}
              >
                {lang === 'zh' ? cat.label : cat.enTitle} ({cat.count})
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSonicGroup('全部')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                sonicGroup === '全部'
                  ? 'bg-accent text-white'
                  : 'border border-line bg-surface-1 text-ink-muted hover:text-ink'
              }`}
            >
              {tr(`全部 (${SONIC_SOUNDS.length})`, `All (${SONIC_SOUNDS.length})`)}
            </button>
            {SONIC_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSonicGroup(g.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  sonicGroup === g.id
                    ? 'bg-accent text-white'
                    : 'border border-line bg-surface-1 text-ink-muted hover:text-ink'
                }`}
              >
                {lang === 'zh' ? g.id : g.enLabel} ({g.count})
              </button>
            ))}
          </div>
        )}

        {/* Sound Cards Grid */}
        {bank === 'game' ? (
          <div className="grid max-h-[580px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
            {filteredPlink.map((item) => {
              const active = item.name === selectedPlink
              const favKey = `game:${item.name}`
              const isFav = favorites.has(favKey)
              const catInfo = PLINK_CATEGORIES.find((c) => c.id === item.cat)
              return (
                <div
                  key={item.name}
                  className={`group flex flex-col justify-between rounded-xl border p-3 transition-all ${
                    active
                      ? 'border-accent bg-accent-dim/60 shadow-xs'
                      : 'border-line bg-surface-1 hover:border-accent/45'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectPlink(item.name)}
                    className="flex flex-col gap-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-ink">
                        {item.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-ink-dim">
                        {Math.round(item.duration * 1000)}ms
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[11px] leading-snug text-ink-muted">
                      {item.desc}
                    </p>
                  </button>

                  <div className="mt-2.5 flex items-center justify-between border-t border-line/60 pt-2">
                    <span className="font-mono text-[10px] text-ink-dim">
                      {catInfo ? (lang === 'zh' ? catInfo.label : catInfo.enTitle) : item.cat}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(favKey)}
                        className={`rounded p-1 transition-colors ${
                          isFav ? 'text-accent' : 'text-ink-dim hover:text-ink'
                        }`}
                        title={tr('收藏', 'Favorite')}
                      >
                        <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportPlinkWav(item.name)}
                        className="rounded p-1 text-ink-dim hover:text-accent"
                        title={tr('直接下载 WAV', 'Download WAV')}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
            {filteredPlink.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-line-strong bg-surface-1 py-12 text-center text-xs text-ink-dim">
                {tr(
                  '没有匹配的游戏音效，请调整搜索词或分类。',
                  'No matching game SFX found. Try another keyword or category.',
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="grid max-h-[580px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4">
            {filteredSonic.slice(0, 240).map((item) => {
              const active = item.name === selectedSonic
              const favKey = `ui:${item.name}`
              const isFav = favorites.has(favKey)
              return (
                <div
                  key={item.name}
                  className={`flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 transition-all ${
                    active
                      ? 'border-accent bg-accent-dim/60 shadow-xs'
                      : 'border-line bg-surface-1 hover:border-accent/45'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSonic(item.name)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <Volume2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span className="truncate font-mono text-[11px] font-medium text-ink">
                      {item.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(favKey)}
                    className={`shrink-0 rounded p-1 transition-colors ${
                      isFav ? 'text-accent' : 'text-ink-dim hover:text-ink'
                    }`}
                    title={tr('收藏', 'Favorite')}
                  >
                    <Star className={`h-3 w-3 ${isFav ? 'fill-current' : ''}`} />
                  </button>
                </div>
              )
            })}
            {filteredSonic.length > 240 && (
              <div className="col-span-full rounded-lg bg-surface-2 px-3 py-2 text-center font-mono text-[11px] text-ink-muted">
                {tr(
                  `当前显示前 240 / ${filteredSonic.length} 个 UI 音效，输入关键词可快速筛选全部 852 项。`,
                  `Showing first 240 of ${filteredSonic.length} UI sounds. Search to filter all 852 items.`,
                )}
              </div>
            )}
            {filteredSonic.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-line-strong bg-surface-1 py-12 text-center text-xs text-ink-dim">
                {tr(
                  '没有匹配的 UI 音效，请调整搜索词或分组。',
                  'No matching UI sounds found. Try another keyword or group.',
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Inspector, Waveform & WAV Export Rail */}
      <div className="space-y-3 lg:sticky lg:top-20">
        {/* Active Sound Header & Waveform */}
        <div className="overflow-hidden rounded-xl border border-line bg-surface-1 shadow-xs">
          <div className="flex items-center justify-between border-b border-line bg-surface-2/80 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-bold text-ink">
                {bank === 'game' ? selectedPlink : selectedSonic}
              </div>
              <div className="truncate text-[11px] text-ink-dim">
                {bank === 'game'
                  ? selectedPlinkInfo?.desc || tr('游戏反馈音效', 'Game Feedback SFX')
                  : tr('物理材质 UI 交互音效', 'Physical-Material UI Sound')}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                bank === 'game'
                  ? handlePlayCurrentPlink()
                  : handleSelectSonic(selectedSonic)
              }
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{tr('试听', 'Play')}</span>
            </button>
          </div>

          <div className="bg-surface-0 p-3">
            <canvas
              ref={waveCanvasRef}
              width={300}
              height={96}
              className="h-24 w-full rounded-lg border border-line bg-surface-1"
            />
            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-ink-dim">
              <span>
                {tr('时长：', 'Dur: ')}
                {activePreview ? `${activePreview.durationMs} ms` : tr('点击录制查看', 'Capture to inspect')}
              </span>
              <span>
                {tr('峰值：', 'Peak: ')}
                {activePreview ? `${activePreview.peakDb.toFixed(1)} dBFS` : '—'}
              </span>
              <span>{activePreview ? `${(activePreview.sampleRate / 1000).toFixed(1)} kHz` : 'WAV'}</span>
            </div>
          </div>
        </div>

        {/* Parameters Card */}
        {bank === 'game' ? (
          <ControlCard
            step="1"
            title={tr('变体与参数微调', 'Variants & Parameters')}
            subtitle={tr('试听与导出的 WAV 完全一致', 'Preview matches exported WAV exactly')}
          >
            <FieldRow label={tr('变体选择（4 Takes）', 'Variant (4 Takes)')}>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setVariant(idx)
                      handleSelectPlink(selectedPlink, idx)
                    }}
                    className={`flex-1 rounded-md border py-1 font-mono text-[11px] font-medium transition-colors ${
                      variant === idx
                        ? 'border-accent bg-accent text-white'
                        : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                    }`}
                  >
                    #{idx + 1}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const nextSeed = Math.floor(Math.random() * 1000)
                    setVariant(nextSeed)
                    handleSelectPlink(selectedPlink, nextSeed)
                  }}
                  className="rounded-md border border-line bg-surface-0 p-1.5 text-ink-muted hover:border-accent/50 hover:text-accent"
                  title={tr('随机微变异', 'Randomize seed')}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                </button>
              </div>
            </FieldRow>

            <FieldRow
              label={tr('音高偏移', 'Pitch Shift')}
              value={`${plinkSemitones > 0 ? '+' : ''}${plinkSemitones} ${tr('半音', 'st')}`}
            >
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={plinkSemitones}
                onChange={(e) => setPlinkSemitones(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>

            <FieldRow label={tr('时长缩放', 'Duration Scale')} value={`${durationScale.toFixed(2)}×`}>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={durationScale}
                onChange={(e) => setDurationScale(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>

            <FieldRow label={tr('试听音量', 'Volume')} value={`${Math.round(volume * 100)}%`}>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>
          </ControlCard>
        ) : (
          <ControlCard
            step="1"
            title={tr('材质与触发手感', 'Material & Trigger Feel')}
            subtitle={tr('导出时自动通过 Web Audio 录制为 WAV', 'Auto-recorded to WAV via Web Audio on export')}
          >
            <FieldRow
              label={tr('音高偏移', 'Pitch Shift')}
              value={`${sonicSemitones > 0 ? '+' : ''}${sonicSemitones} ${tr('半音', 'st')}`}
            >
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={sonicSemitones}
                onChange={(e) => setSonicSemitones(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>

            <FieldRow label={tr('力度层次', 'Emphasis')}>
              <div className="grid grid-cols-3 gap-1 rounded-md border border-line bg-surface-0 p-0.5">
                {(
                  [
                    ['subtle', tr('轻柔', 'Subtle')],
                    ['normal', tr('标准', 'Normal')],
                    ['strong', tr('厚重', 'Strong')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSonicEmphasis(val)}
                    className={`rounded py-1 text-[11px] font-medium ${
                      sonicEmphasis === val ? 'bg-accent text-white' : 'text-ink-muted'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </FieldRow>

            <div className="grid grid-cols-2 gap-2">
              <FieldRow label={tr('音高倾向', 'Direction')}>
                <div className="grid grid-cols-2 gap-1 rounded-md border border-line bg-surface-0 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSonicDirection('forward')}
                    className={`rounded py-1 text-[11px] ${
                      sonicDirection === 'forward' ? 'bg-accent text-white' : 'text-ink-muted'
                    }`}
                  >
                    {tr('上扬', 'Forward')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSonicDirection('back')}
                    className={`rounded py-1 text-[11px] ${
                      sonicDirection === 'back' ? 'bg-accent text-white' : 'text-ink-muted'
                    }`}
                  >
                    {tr('回落', 'Back')}
                  </button>
                </div>
              </FieldRow>

              <FieldRow label={tr('触发方式', 'Input Device')}>
                <select
                  value={sonicInput}
                  onChange={(e) =>
                    setSonicInput(e.target.value as 'mouse' | 'touch' | 'pen' | 'keyboard')
                  }
                  className="w-full rounded-md border border-line bg-surface-0 px-2 py-1 text-xs text-ink"
                >
                  <option value="mouse">{tr('鼠标', 'Mouse')}</option>
                  <option value="touch">{tr('触控', 'Touch')}</option>
                  <option value="pen">{tr('触控笔', 'Pen')}</option>
                  <option value="keyboard">{tr('键盘', 'Keyboard')}</option>
                </select>
              </FieldRow>
            </div>

            <FieldRow label={tr('音量', 'Volume')} value={`${Math.round(volume * 100)}%`}>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>
          </ControlCard>
        )}

        {/* Export Actions */}
        <div className="space-y-2">
          {bank === 'game' ? (
            <>
              <button
                type="button"
                disabled={!plinkPreview || busy}
                onClick={() => handleExportPlinkWav(selectedPlink)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tr('导出当前 WAV', 'Export Current WAV')}</span>
              </button>

              <button
                type="button"
                disabled={!plinkPreview || busy}
                onClick={handleExportPlinkTakes}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface-1 px-4 py-2 text-xs font-medium text-ink hover:border-accent/60 hover:text-accent disabled:opacity-40"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>{tr('导出 4 变体 WAV（ZIP）', 'Export 4 Takes WAV (ZIP)')}</span>
              </button>

              {favGameCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleExportFavoritePlinkZip}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-accent/35 bg-accent-dim px-4 py-2 text-xs font-semibold text-accent hover:bg-accent/15 disabled:opacity-40"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>
                    {tr(
                      `批量导出已收藏游戏音效（${favGameCount} 个 WAV）`,
                      `Export Favorited Game SFX (${favGameCount} WAVs)`,
                    )}
                  </span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCaptureAndExportSonic(selectedSonic, true)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {busy
                    ? tr('正在录制 WAV…', 'Recording WAV…')
                    : tr('录制并导出 WAV', 'Capture & Export WAV')}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCaptureAndExportSonic(selectedSonic, false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface-1 px-4 py-2 text-xs font-medium text-ink hover:border-accent/60 hover:text-accent disabled:opacity-40"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>{tr('仅采集波形预览', 'Capture Waveform Only')}</span>
              </button>
            </>
          )}
        </div>

        <p
          role="status"
          className="rounded-lg border border-line bg-surface-1 px-3 py-2 text-[11px] leading-relaxed text-ink-muted"
        >
          {status ?? defaultStatus}
        </p>
      </div>
    </div>
  )
}
