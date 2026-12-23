import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  ImagePlus,
  Layers,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Video,
} from 'lucide-react'
import { CanvasStage } from '../../components/CanvasStage.tsx'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import { canvasToPngBlob, downloadBlob, hexToRgb, loadImageElement } from '../../core/imageUtils.ts'
import {
  composeSpritesheet,
  decodeGifToFrames,
  encodeFramesToGif,
  exportFramesToZip,
  extractFramesFromVideo,
  loadImagesAsFrames,
  sliceSpritesheetToFrames,
} from '../../lib/spriteFrames.ts'
import type { SpriteFrame } from '../../lib/spriteFrames.ts'
import { useI18n } from '../../core/i18n.tsx'

type ImportTab = 'sheet' | 'gif' | 'video' | 'images'
type LoopMode = 'forward' | 'pingpong' | 'reverse'

export function SpritesheetModule() {
  const { tr } = useI18n()
  const [importTab, setImportTab] = useState<ImportTab>('sheet')

  // Sheet import params
  const sheetInputRef = useRef<HTMLInputElement>(null)
  const [sheetImg, setSheetImg] = useState<{ img: HTMLImageElement; url: string; name: string } | null>(
    null,
  )
  const [sliceCols, setSliceCols] = useState(4)
  const [sliceRows, setSliceRows] = useState(4)
  const [marginX, setMarginX] = useState(0)
  const [marginY, setMarginY] = useState(0)
  const [gapX, setGapX] = useState(0)
  const [gapY, setGapY] = useState(0)

  // GIF / Images / Video inputs
  const gifInputRef = useRef<HTMLInputElement>(null)
  const multiInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)

  // Video extraction params (FrameRonin inspired)
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [videoStart, setVideoStart] = useState(0)
  const [videoEnd, setVideoEnd] = useState(3)
  const [videoFps, setVideoFps] = useState(12)
  const [videoMaxFrames, setVideoMaxFrames] = useState(48)
  const [videoWidth, setVideoWidth] = useState(256)
  const [videoChroma, setVideoChroma] = useState(false)
  const [videoKeyColor, setVideoKeyColor] = useState('#00ff00')
  const [videoTolerance, setVideoTolerance] = useState(48)

  // Frames & animation playback
  const [frames, setFrames] = useState<SpriteFrame[]>([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [fps, setFps] = useState(12)
  const [loopMode, setLoopMode] = useState<LoopMode>('forward')
  const [flipX, setFlipX] = useState(false)
  const [onionSkin, setOnionSkin] = useState(false)

  // Export packing options (decoupled from slice grid!)
  const [exportCols, setExportCols] = useState(4)
  const [exportPadding, setExportPadding] = useState(0)
  const [gifTransparent, setGifTransparent] = useState(true)

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ text: string; isError?: boolean }>({
    text: '',
  })

  const playerCanvasRef = useRef<HTMLCanvasElement>(null)

  // Clean up sheet URL on unmount
  useEffect(() => {
    return () => {
      if (sheetImg) URL.revokeObjectURL(sheetImg.url)
    }
  }, [sheetImg])

  const activeFrames = useMemo(() => frames.filter((f) => f.enabled), [frames])

  // Build playback index sequence based on loop mode
  const playbackOrder = useMemo(() => {
    const n = activeFrames.length
    if (n === 0) return []
    const forward = Array.from({ length: n }, (_, i) => i)
    if (loopMode === 'forward') return forward
    if (loopMode === 'reverse') return forward.reverse()
    if (n <= 2) return forward
    return [...forward, ...forward.slice(1, -1).reverse()]
  }, [activeFrames.length, loopMode])

  const [playStep, setPlayStep] = useState(0)

  const replaceFrames = useCallback((next: SpriteFrame[]) => {
    setFrames(next)
    setPlayStep(0)
    setCurrentIdx(0)
  }, [])

  // Animation loop
  useEffect(() => {
    if (!playing || playbackOrder.length <= 1) return
    const intervalMs = Math.max(16, Math.round(1000 / Math.max(1, fps)))
    const id = window.setInterval(() => {
      setPlayStep((prev) => {
        const next = (prev + 1) % playbackOrder.length
        setCurrentIdx(playbackOrder[next])
        return next
      })
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [playing, fps, playbackOrder])

  // Spacebar play/pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return
      if (activeFrames.length > 0) {
        e.preventDefault()
        setPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeFrames.length])

  // Draw current frame (+ optional onion skin + flipX) onto player canvas
  const currentFrame = activeFrames[currentIdx] ?? activeFrames[0] ?? null
  const prevFrame =
    onionSkin && activeFrames.length > 1
      ? activeFrames[(currentIdx - 1 + activeFrames.length) % activeFrames.length]
      : null

  useEffect(() => {
    const canvas = playerCanvasRef.current
    if (!canvas || !currentFrame) return
    const w = Math.max(...activeFrames.map((f) => f.width))
    const h = Math.max(...activeFrames.map((f) => f.height))
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    ctx.imageSmoothingEnabled = false

    const drawCentered = (frame: SpriteFrame, alpha: number) => {
      ctx.save()
      ctx.globalAlpha = alpha
      if (flipX) {
        ctx.translate(w, 0)
        ctx.scale(-1, 1)
      }
      const ox = Math.floor((w - frame.width) / 2)
      const oy = Math.floor((h - frame.height) / 2)
      ctx.drawImage(frame.canvas, ox, oy)
      ctx.restore()
    }

    if (prevFrame) drawCentered(prevFrame, 0.28)
    drawCentered(currentFrame, 1)
  }, [currentFrame, prevFrame, activeFrames, flipX])

  // Handlers for each import source
  const handleSelectSheet = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return
    try {
      const { image, url } = await loadImageElement(file)
      setSheetImg((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return { img: image, url, name: file.name }
      })
      const sliced = sliceSpritesheetToFrames(image, sliceCols, sliceRows, {
        marginX,
        marginY,
        gapX,
        gapY,
        fps,
      })
      replaceFrames(sliced)
      setExportCols(sliceCols)
      setStatus({
        text: `已按 ${sliceCols}×${sliceRows} 切分 ${file.name}，共 ${sliced.length} 帧（每帧 ${sliced[0].width}×${sliced[0].height}px）。`,
      })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '精灵表切分失败。', isError: true })
    }
  }

  const handleResliceSheet = () => {
    if (!sheetImg) return
    try {
      const sliced = sliceSpritesheetToFrames(sheetImg.img, sliceCols, sliceRows, {
        marginX,
        marginY,
        gapX,
        gapY,
        fps,
      })
      replaceFrames(sliced)
      setExportCols(sliceCols)
      setStatus({
        text: `已重新切分为 ${sliceCols}×${sliceRows}，共 ${sliced.length} 帧（每帧 ${sliced[0].width}×${sliced[0].height}px）。`,
      })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '切分失败。', isError: true })
    }
  }

  const handleLoadGif = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setStatus({ text: `正在解析 GIF：${file.name}…` })
    try {
      const decoded = await decodeGifToFrames(file)
      replaceFrames(decoded)
      const avgDelay = decoded.reduce((s, f) => s + f.delayMs, 0) / decoded.length
      setFps(Math.max(1, Math.min(60, Math.round(1000 / avgDelay))))
      setExportCols(Math.min(8, decoded.length))
      setStatus({
        text: `已解析 GIF 共 ${decoded.length} 帧（${decoded[0].width}×${decoded[0].height}px）。`,
      })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : 'GIF 解析失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  const handleExtractVideo = async () => {
    if (!videoFile || busy) return
    setBusy(true)
    setStatus({ text: '正在从视频抽取序列帧…' })
    try {
      const extracted = await extractFramesFromVideo(videoFile, {
        startSec: videoStart,
        endSec: videoEnd,
        fps: videoFps,
        maxFrames: videoMaxFrames,
        targetWidth: videoWidth,
        chromaKey: videoChroma
          ? {
              keyColor: hexToRgb(videoKeyColor),
              mode: 'global',
              tolerance: videoTolerance,
              feather: 10,
              spillSuppression: 45,
              edgeErosion: 0,
              hardAlpha: true,
            }
          : null,
        onProgress: (cur, total) => setStatus({ text: `正在抽取视频帧：${cur} / ${total}…` }),
      })
      replaceFrames(extracted)
      setFps(videoFps)
      setExportCols(Math.min(8, extracted.length))
      setStatus({
        text: `已从视频抽取 ${extracted.length} 帧（${extracted[0].width}×${extracted[0].height}px）。`,
      })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '视频抽帧失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  const handleLoadMultiImages = async (fileList: FileList | null) => {
    if (!fileList?.length) return
    setBusy(true)
    try {
      const list = Array.from(fileList).filter((f) => f.type.startsWith('image/'))
      const loaded = await loadImagesAsFrames(list, fps)
      replaceFrames(loaded)
      setExportCols(Math.min(8, loaded.length))
      setStatus({ text: `已按文件名自然排序导入 ${loaded.length} 张序列帧。` })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '导入失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  // Timeline operations
  const toggleFrame = (id: string) => {
    setFrames((prev) => prev.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)))
  }

  const moveFrame = (index: number, delta: -1 | 1) => {
    setFrames((prev) => {
      const target = index + delta
      if (target < 0 || target >= prev.length) return prev
      const next = prev.slice()
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const removeFrame = (id: string) => {
    setFrames((prev) => prev.filter((f) => f.id !== id))
  }

  const stepFrame = useCallback(
    (delta: number) => {
      if (!activeFrames.length) return
      setPlaying(false)
      setCurrentIdx((prev) => (prev + delta + activeFrames.length) % activeFrames.length)
    },
    [activeFrames.length],
  )

  // Exports
  const handleExportSheet = async () => {
    if (!activeFrames.length) return
    try {
      const { canvas, atlasJson, rows } = composeSpritesheet(frames, {
        columns: exportCols,
        padding: exportPadding,
        fps,
      })
      downloadBlob(await canvasToPngBlob(canvas), `spritesheet_${exportCols}x${rows}.png`)
      downloadBlob(new Blob([atlasJson], { type: 'application/json' }), `spritesheet_atlas.json`)
      setStatus({
        text: `已导出精灵表 PNG（${canvas.width}×${canvas.height}px，${exportCols}×${rows}）及 JSON 图集元数据。`,
      })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '精灵表导出失败。', isError: true })
    }
  }

  const handleExportGif = async () => {
    if (!activeFrames.length || busy) return
    setBusy(true)
    setStatus({ text: '正在编码动态 GIF…' })
    try {
      const blob = await encodeFramesToGif(frames, { fps, transparent: gifTransparent })
      downloadBlob(blob, `animation_${fps}fps.gif`)
      setStatus({ text: `已导出 ${activeFrames.length} 帧动态 GIF（${fps} FPS）。` })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : 'GIF 编码失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  const handleExportZip = async () => {
    if (!activeFrames.length || busy) return
    setBusy(true)
    try {
      const blob = await exportFramesToZip(frames, 'sprite_frame')
      downloadBlob(blob, `sprite_frames_${activeFrames.length}.zip`)
      setStatus({ text: `已打包导出 ${activeFrames.length} 张启用帧 PNG ZIP。` })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : 'ZIP 打包失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[330px_1fr] items-start">
      {/* Left Control Rail */}
      <div className="space-y-3">
        {/* Source Input Mode Tabs */}
        <div className="grid grid-cols-4 gap-1 rounded-lg border border-line bg-surface-1 p-1">
          {(
            [
              ['sheet', tr('精灵表', 'Sheet'), Layers],
              ['gif', tr('GIF 拆帧', 'GIF Split'), Film],
              ['video', tr('视频抽帧', 'Video'), Video],
              ['images', tr('多图合成', 'Images'), ImagePlus],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setImportTab(id)}
              className={`flex flex-col items-center gap-1 rounded-md py-1.5 text-[12px] font-medium transition-colors ${
                importTab === id
                  ? 'bg-accent/20 text-accent'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Input Panel */}
        {importTab === 'sheet' && (
          <ControlCard step="1" title={tr('精灵表切分 (N×M)', 'Slice Spritesheet (N×M)')} subtitle={tr('切块行列与导出排列独立解耦', 'Decoupled slice & export grids')}>
            <input
              ref={sheetInputRef}
              type="file"
              accept="image/*"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                handleSelectSheet(e.target.files?.[0])
                e.target.value = ''
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => sheetInputRef.current?.click()}
              className="flex w-full items-center justify-between rounded border border-dashed border-line-strong bg-surface-0 px-3 py-2 text-left hover:border-accent/60"
            >
              <span className="truncate text-xs text-ink">
                {sheetImg ? sheetImg.name : tr('选择精灵表图片…', 'Choose spritesheet…')}
              </span>
              <Upload className="h-3.5 w-3.5 shrink-0 text-accent" />
            </button>

            <div className="grid grid-cols-2 gap-2">
              <FieldRow label={tr('切分列数', 'Slice Cols')}>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={sliceCols}
                  onChange={(e) => setSliceCols(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('切分行数', 'Slice Rows')}>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={sliceRows}
                  onChange={(e) => setSliceRows(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('水平边距 (px)', 'Margin X (px)')}>
                <input
                  type="number"
                  min={0}
                  value={marginX}
                  onChange={(e) => setMarginX(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('垂直边距 (px)', 'Margin Y (px)')}>
                <input
                  type="number"
                  min={0}
                  value={marginY}
                  onChange={(e) => setMarginY(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('列间隔 (px)', 'Gap X (px)')}>
                <input
                  type="number"
                  min={0}
                  value={gapX}
                  onChange={(e) => setGapX(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('行间隔 (px)', 'Gap Y (px)')}>
                <input
                  type="number"
                  min={0}
                  value={gapY}
                  onChange={(e) => setGapY(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
            </div>

            <button
              type="button"
              disabled={!sheetImg}
              onClick={handleResliceSheet}
              className="w-full rounded-md border border-accent/40 bg-accent-dim py-1.5 text-xs font-medium text-accent hover:bg-accent/20 disabled:opacity-40"
            >
              {tr('应用网格重新切分', 'Re-Slice with Grid')}
            </button>
          </ControlCard>
        )}

        {importTab === 'gif' && (
          <ControlCard step="1" title={tr('GIF 动图拆帧', 'Split Animated GIF')} subtitle={tr('自动还原帧叠加与延迟时长', 'Restores frame disposal & delays')}>
            <input
              ref={gifInputRef}
              type="file"
              accept="image/gif"
              onChange={(e) => {
                handleLoadGif(e.target.files?.[0])
                e.target.value = ''
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => gifInputRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-line-strong bg-surface-0 p-5 text-center hover:border-accent/60"
            >
              <Film className="h-5 w-5 text-accent" />
              <span className="text-xs font-medium text-ink">{tr('选择动态 GIF 文件', 'Select Animated GIF')}</span>
              <span className="font-mono text-[12px] text-ink-dim">
                {tr('拆帧后可逐帧删改、重排并导出精灵表', 'Edit, reorder frames & export as spritesheet')}
              </span>
            </button>
          </ControlCard>
        )}

        {importTab === 'video' && (
          <ControlCard step="1" title={tr('视频转序列帧', 'Video to Frames')} subtitle={tr('纯前端区间抽帧，可选同步绿幕去背', 'Client-side extraction with optional chroma key')}>
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) setVideoFile(file)
                e.target.value = ''
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="flex w-full items-center justify-between rounded border border-dashed border-line-strong bg-surface-0 px-3 py-2 text-left hover:border-accent/60"
            >
              <span className="truncate text-xs text-ink">
                {videoFile ? videoFile.name : tr('选择 MP4 / WebM 视频…', 'Choose MP4 / WebM video…')}
              </span>
              <Video className="h-3.5 w-3.5 shrink-0 text-accent" />
            </button>

            <div className="grid grid-cols-2 gap-2">
              <FieldRow label={tr('起始秒 (s)', 'Start (s)')}>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={videoStart}
                  onChange={(e) => setVideoStart(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('结束秒 (s)', 'End (s)')}>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={videoEnd}
                  onChange={(e) => setVideoEnd(Math.max(0.1, Number(e.target.value) || 1))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('采样 FPS', 'Sample FPS')}>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={videoFps}
                  onChange={(e) => setVideoFps(Math.max(1, Math.min(30, Number(e.target.value) || 12)))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
              <FieldRow label={tr('输出宽度 (px)', 'Output Width (px)')}>
                <input
                  type="number"
                  min={32}
                  max={1024}
                  value={videoWidth}
                  onChange={(e) => setVideoWidth(Math.max(32, Number(e.target.value) || 256))}
                  className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
                />
              </FieldRow>
            </div>

            <FieldRow label={tr('最大抽帧上限', 'Max Frames')} value={`${videoMaxFrames}`}>
              <input
                type="range"
                min={4}
                max={96}
                value={videoMaxFrames}
                onChange={(e) => setVideoMaxFrames(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>

            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={videoChroma}
                onChange={(e) => setVideoChroma(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>{tr('抽帧时同步绿幕/纯色去背', 'Apply chroma key during extraction')}</span>
            </label>

            {videoChroma && (
              <div className="flex items-center gap-2 rounded border border-line bg-surface-0 p-2">
                <input
                  type="color"
                  value={videoKeyColor}
                  onChange={(e) => setVideoKeyColor(e.target.value)}
                  className="h-7 w-9 cursor-pointer rounded border border-line bg-surface-1 p-0.5"
                />
                <div className="flex-1">
                  <FieldRow label={tr('色差容差', 'Tolerance')} value={`${videoTolerance}`}>
                    <input
                      type="range"
                      min={5}
                      max={120}
                      value={videoTolerance}
                      onChange={(e) => setVideoTolerance(Number(e.target.value))}
                      className="w-full"
                    />
                  </FieldRow>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!videoFile || busy}
              onClick={handleExtractVideo}
              className="w-full rounded-md bg-accent py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
            >
              {busy ? tr('抽帧中…', 'Extracting…') : tr('开始抽取视频帧', 'Extract Video Frames')}
            </button>
          </ControlCard>
        )}

        {importTab === 'images' && (
          <ControlCard step="1" title={tr('多图序列导入', 'Import Image Sequence')} subtitle={tr('按文件名自然排序并合并为动画', 'Natural-sorted by filename')}>
            <input
              ref={multiInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                handleLoadMultiImages(e.target.files)
                e.target.value = ''
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => multiInputRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-line-strong bg-surface-0 p-5 text-center hover:border-accent/60"
            >
              <ImagePlus className="h-5 w-5 text-accent" />
              <span className="text-xs font-medium text-ink">{tr('批量选择多张 PNG / WebP', 'Select multiple PNG / WebP files')}</span>
              <span className="font-mono text-[12px] text-ink-dim">{tr('支持一次性拖入或框选序列帧', 'Drop or multi-select frames at once')}</span>
            </button>
          </ControlCard>
        )}

        {/* Step 2: Export Settings */}
        <ControlCard step="2" title={tr('导出与重排图集', 'Repack & Export')} subtitle={tr('支持精灵表+JSON / 动态GIF / 序列ZIP', 'Spritesheet+JSON / Animated GIF / Frame ZIP')}>
          <div className="grid grid-cols-2 gap-2">
            <FieldRow label={tr('导出图集列数', 'Export Columns')}>
              <input
                type="number"
                min={1}
                max={64}
                value={exportCols}
                onChange={(e) => setExportCols(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
              />
            </FieldRow>
            <FieldRow label={tr('帧间距 (px)', 'Padding (px)')}>
              <input
                type="number"
                min={0}
                max={64}
                value={exportPadding}
                onChange={(e) => setExportPadding(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
              />
            </FieldRow>
          </div>

          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={gifTransparent}
              onChange={(e) => setGifTransparent(e.target.checked)}
              className="accent-indigo-600"
            />
            <span>{tr('导出 GIF 保持透明背景', 'Preserve transparency in GIF')}</span>
          </label>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={!activeFrames.length || busy}
              onClick={handleExportSheet}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{tr('导出精灵表 PNG + Atlas JSON', 'Export Sheet PNG + Atlas JSON')}</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!activeFrames.length || busy}
                onClick={handleExportGif}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 py-2 text-xs font-medium text-ink hover:border-accent/60 hover:text-accent disabled:opacity-40"
              >
                <Film className="h-3.5 w-3.5" />
                <span>{tr('导出 GIF', 'Export GIF')}</span>
              </button>
              <button
                type="button"
                disabled={!activeFrames.length || busy}
                onClick={handleExportZip}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 py-2 text-xs font-medium text-ink hover:border-accent/60 hover:text-accent disabled:opacity-40"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>{tr('序列帧 ZIP', 'Frames ZIP')}</span>
              </button>
            </div>
          </div>
        </ControlCard>

        <p
          role="status"
          className={`rounded-md border px-3 py-2 text-[13px] leading-relaxed ${
            status.isError
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300'
              : 'border-line bg-surface-1 text-ink-muted'
          }`}
        >
          {status.text || tr('支持精灵表切分、GIF 拆帧、视频抽帧与多图序列导入。', 'Supports spritesheet slicing, GIF splitting, video extraction, and image sequences.')}
        </p>
      </div>

      {/* Right Stage: Animation Player + Non-Destructive Frame Timeline */}
      <div className="space-y-4">
        <CanvasStage
          title={tr('实时动画预览', 'Live Animation Preview')}
          meta={
            currentFrame
              ? `帧 ${currentIdx + 1}/${activeFrames.length} · ${currentFrame.width}×${currentFrame.height}px · ${fps} FPS`
              : tr('未载入帧序列', 'No frames loaded')
          }
          hasContent={Boolean(currentFrame)}
          minHeightClass="min-h-[340px]"
          onDropFiles={(files) => {
            if (files.length > 1) handleLoadMultiImages(files)
            else if (files[0]?.type === 'image/gif') handleLoadGif(files[0])
            else if (files[0]?.type.startsWith('video/')) {
              setImportTab('video')
              setVideoFile(files[0])
              setStatus({ text: `已选择视频 ${files[0].name}，点击左侧「开始抽取视频帧」。` })
            } else handleSelectSheet(files[0])
          }}
          emptyState={
            <div className="flex flex-col items-center gap-2 text-center text-ink-dim">
              <Film className="h-7 w-7 opacity-45" />
              <div className="text-xs text-ink-muted">{tr('拖入精灵表、GIF、视频或多张 PNG 序列帧', 'Drop spritesheet, GIF, video, or PNG frames here')}</div>
              <div className="font-mono text-[13px]">{tr('支持空格键播放/暂停 · 洋葱皮叠加预览', 'Space to play/pause · Onion skin overlay')}</div>
            </div>
          }
          footerLeft={
            currentFrame ? `当前帧：${currentFrame.label}（步骤 ${playStep + 1}）` : tr('等待导入素材', 'Waiting for media')
          }
          footerRight={`${loopMode.toUpperCase()}${onionSkin ? ' · ONION' : ''}${flipX ? ' · FLIP' : ''}`}
        >
          {({ zoom, pixelated }) => (
            <canvas
              ref={playerCanvasRef}
              style={
                currentFrame && zoom !== 'fit'
                  ? {
                      width: `${currentFrame.width * zoom}px`,
                      height: `${currentFrame.height * zoom}px`,
                    }
                  : undefined
              }
              className={`block rounded-xs shadow-[0_0_0_1px_rgba(15,23,42,0.12)] ${
                zoom === 'fit' ? 'max-h-[400px] max-w-full h-auto w-auto' : ''
              } ${pixelated ? 'pixelated' : ''}`}
            />
          )}
        </CanvasStage>

        {/* Playback Transport Bar */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-1 px-3.5 py-2.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!activeFrames.length}
              onClick={() => stepFrame(-1)}
              className="rounded border border-line bg-surface-0 p-1.5 text-ink-muted hover:text-ink disabled:opacity-40"
              title={tr('上一帧', 'Previous frame')}
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!activeFrames.length}
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1 rounded bg-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
              title={tr('播放 / 暂停 (Space)', 'Play / Pause (Space)')}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{playing ? tr('暂停', 'Pause') : tr('播放', 'Play')}</span>
            </button>
            <button
              type="button"
              disabled={!activeFrames.length}
              onClick={() => stepFrame(1)}
              className="rounded border border-line bg-surface-0 p-1.5 text-ink-muted hover:text-ink disabled:opacity-40"
              title={tr('下一帧', 'Next frame')}
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[13px] text-ink-dim">FPS</span>
            <input
              type="range"
              min={1}
              max={60}
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="w-24"
            />
            <span className="w-7 font-mono text-xs text-ink">{fps}</span>
          </div>

          <div className="flex items-center rounded border border-line bg-surface-0 p-0.5 text-[13px]">
            {(
              [
                ['forward', tr('正向', 'Fwd')],
                ['pingpong', tr('往返', 'Ping-Pong')],
                ['reverse', tr('反向', 'Rev')],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setLoopMode(mode)}
                className={`rounded px-2 py-0.5 ${
                  loopMode === mode ? 'bg-accent/20 text-accent font-medium' : 'text-ink-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnionSkin((v) => !v)}
            className={`rounded border px-2 py-1 text-[13px] transition-colors ${
              onionSkin
                ? 'border-accent/50 bg-accent-dim text-accent'
                : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
            }`}
          >
            {tr('洋葱皮', 'Onion Skin')}
          </button>

          <button
            type="button"
            onClick={() => setFlipX((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[13px] transition-colors ${
              flipX
                ? 'border-accent/50 bg-accent-dim text-accent'
                : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
            }`}
          >
            <FlipHorizontal2 className="h-3 w-3" />
            <span>{tr('水平镜像', 'Flip H')}</span>
          </button>
        </div>

        {/* Non-destructive Frame Timeline */}
        {frames.length > 0 && (
          <div className="rounded-lg border border-line bg-surface-1 p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[13px] font-semibold uppercase tracking-wider text-ink-muted">
                {tr(`非破坏式帧时间轴 · 已启用 ${activeFrames.length} / ${frames.length} 帧`, `Non-Destructive Timeline · ${activeFrames.length} / ${frames.length} Active`)}
              </span>
              <div className="flex items-center gap-1.5 text-[13px]">
                <button
                  type="button"
                  onClick={() => setFrames((prev) => prev.map((f) => ({ ...f, enabled: true })))}
                  className="rounded border border-line bg-surface-0 px-2 py-0.5 text-ink-muted hover:text-ink"
                >
                  {tr('全部启用', 'Enable All')}
                </button>
                <button
                  type="button"
                  onClick={() => replaceFrames([])}
                  className="rounded border border-line bg-surface-0 px-2 py-0.5 text-ink-muted hover:border-rose-300 hover:text-rose-600"
                >
                  {tr('清空', 'Clear')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
              {frames.map((frame, idx) => {
                const isCurrent = currentFrame?.id === frame.id
                return (
                  <div
                    key={frame.id}
                    className={`group flex flex-col overflow-hidden rounded-md border transition-colors ${
                      isCurrent
                        ? 'border-accent bg-accent-dim/40'
                        : frame.enabled
                          ? 'border-line bg-surface-0'
                          : 'border-line/60 bg-surface-0/40 opacity-45'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const activePos = activeFrames.findIndex((af) => af.id === frame.id)
                        if (activePos >= 0) {
                          setPlaying(false)
                          setCurrentIdx(activePos)
                        }
                      }}
                      className="flex aspect-square items-center justify-center bg-checkerboard p-1.5"
                    >
                      <img
                        src={frame.previewUrl}
                        alt={frame.label}
                        className="max-h-full max-w-full object-contain pixelated"
                      />
                    </button>

                    <div className="flex items-center justify-between border-t border-line px-1.5 py-1">
                      <span className="truncate font-mono text-[11px] text-ink-dim" title={frame.label}>
                        #{idx + 1}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => moveFrame(idx, -1)}
                          disabled={idx === 0}
                          className="p-0.5 text-ink-dim hover:text-ink disabled:opacity-25"
                          title={tr('左移', 'Move left')}
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveFrame(idx, 1)}
                          disabled={idx === frames.length - 1}
                          className="p-0.5 text-ink-dim hover:text-ink disabled:opacity-25"
                          title={tr('右移', 'Move right')}
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFrame(frame.id)}
                          className="p-0.5 text-ink-dim hover:text-accent"
                          title={frame.enabled ? tr('隐藏此帧', 'Hide frame') : tr('启用此帧', 'Enable frame')}
                        >
                          {frame.enabled ? (
                            <Eye className="h-3 w-3" />
                          ) : (
                            <EyeOff className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFrame(frame.id)}
                          className="p-0.5 text-ink-dim hover:text-rose-600"
                          title={tr('删除', 'Delete')}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
