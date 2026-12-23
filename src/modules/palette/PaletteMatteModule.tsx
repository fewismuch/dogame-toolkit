import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent } from 'react'
import { Check, Copy, Download, Layers, Pipette, Sparkles, Upload } from 'lucide-react'
import { CanvasStage } from '../../components/CanvasStage.tsx'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import { chromaKeyMatte, doubleBackgroundMatte } from '../../lib/matting.ts'
import { canvasToPngBlob, downloadBlob, hexToRgb, readFileToBuffer, rgbToHex } from '../../core/imageUtils.ts'
import {
  buildGimpPalette,
  reduceColors,
  renderPaletteStripCanvas,
} from '../../lib/reduceColors.ts'
import type { RawImageBuffer } from '../../core/imageUtils.ts'
import { useI18n } from '../../core/i18n.tsx'

type SubMode = 'single' | 'double'


export function PaletteMatteModule() {
  const { tr } = useI18n()
  const [subMode, setSubMode] = useState<SubMode>('single')

  // Single-image state
  const singleInputRef = useRef<HTMLInputElement>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement>(null)
  const [sourceName, setSourceName] = useState('')
  const [sourceBuffer, setSourceBuffer] = useState<RawImageBuffer | null>(null)
  const [picking, setPicking] = useState(false)

  // Chroma key options
  const [enableMatte, setEnableMatte] = useState(true)
  const [matteMode, setMatteMode] = useState<'flood' | 'global'>('flood')
  const [keyColor, setKeyColor] = useState('#00ff00')
  const [tolerance, setTolerance] = useState(32)
  const [feather, setFeather] = useState(12)
  const [spillSuppression, setSpillSuppression] = useState(35)
  const [edgeErosion, setEdgeErosion] = useState(0)
  const [hardAlpha, setHardAlpha] = useState(true)

  // OKLab Palette quantization options
  const [enableQuantize, setEnableQuantize] = useState(true)
  const [colorCount, setColorCount] = useState(32)
  const [cleanupIsolated, setCleanupIsolated] = useState(true)
  const [copiedHex, setCopiedHex] = useState<string | null>(null)

  // Double-background state (FrameRonin differential alpha matting)
  const blackInputRef = useRef<HTMLInputElement>(null)
  const whiteInputRef = useRef<HTMLInputElement>(null)
  const [blackBg, setBlackBg] = useState<{ name: string; buf: RawImageBuffer } | null>(null)
  const [whiteBg, setWhiteBg] = useState<{ name: string; buf: RawImageBuffer } | null>(null)
  const [noiseFloor, setNoiseFloor] = useState(6)
  const [doubleHardAlpha, setDoubleHardAlpha] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleLoadSingle = useCallback(async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return
    try {
      setErrorMsg(null)
      const buf = await readFileToBuffer(file)
      setSourceBuffer(buf)
      setSourceName(file.name)
      setKeyColor(rgbToHex(buf.data.slice(0, 3)))
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取图片失败')
    }
  }, [])

  const handleLoadDouble = async (kind: 'black' | 'white', file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return
    try {
      setErrorMsg(null)
      const buf = await readFileToBuffer(file)
      if (kind === 'black') setBlackBg({ name: file.name, buf })
      else setWhiteBg({ name: file.name, buf })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取图片失败')
    }
  }

  // Compute processed result
  const processed = useMemo<{
    imageData: ImageData | null
    palette: string[]
    uniqueInput: number
    error: string | null
  }>(() => {
    if (subMode === 'double') {
      if (!blackBg || !whiteBg) {
        return { imageData: null, palette: [], uniqueInput: 0, error: null }
      }
      try {
        const matted = doubleBackgroundMatte(blackBg.buf, whiteBg.buf, {
          noiseFloor,
          hardAlpha: doubleHardAlpha,
        })
        if (enableQuantize) {
          const q = reduceColors(matted, colorCount, { cleanup: cleanupIsolated })
          return {
            imageData: q.imageData,
            palette: q.palette,
            uniqueInput: q.uniqueInputColors,
            error: null,
          }
        }
        return { imageData: matted, palette: [], uniqueInput: 0, error: null }
      } catch (err) {
        return {
          imageData: null,
          palette: [],
          uniqueInput: 0,
          error: err instanceof Error ? err.message : '双背景抠图失败',
        }
      }
    }

    if (!sourceBuffer) {
      return { imageData: null, palette: [], uniqueInput: 0, error: null }
    }

    let current: RawImageBuffer = sourceBuffer
    if (enableMatte) {
      const matted = chromaKeyMatte(sourceBuffer, {
        keyColor: hexToRgb(keyColor),
        mode: matteMode,
        tolerance,
        feather,
        spillSuppression,
        edgeErosion,
        hardAlpha,
      })
      current = matted
    }

    if (enableQuantize) {
      const q = reduceColors(current, colorCount, { cleanup: cleanupIsolated })
      return {
        imageData: q.imageData,
        palette: q.palette,
        uniqueInput: q.uniqueInputColors,
        error: null,
      }
    }

    return {
      imageData: new ImageData(new Uint8ClampedArray(current.data), current.width, current.height),
      palette: [],
      uniqueInput: 0,
      error: null,
    }
  }, [
    subMode,
    sourceBuffer,
    enableMatte,
    matteMode,
    keyColor,
    tolerance,
    feather,
    spillSuppression,
    edgeErosion,
    hardAlpha,
    enableQuantize,
    colorCount,
    cleanupIsolated,
    blackBg,
    whiteBg,
    noiseFloor,
    doubleHardAlpha,
  ])

  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!canvas || !processed.imageData) return
    canvas.width = processed.imageData.width
    canvas.height = processed.imageData.height
    canvas.getContext('2d')!.putImageData(processed.imageData, 0, 0)
  }, [processed.imageData])

  const handleCanvasPick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!picking || !sourceBuffer || !previewCanvasRef.current) return
    const rect = previewCanvasRef.current.getBoundingClientRect()
    const x = Math.min(
      sourceBuffer.width - 1,
      Math.max(0, Math.floor(((e.clientX - rect.left) * sourceBuffer.width) / rect.width)),
    )
    const y = Math.min(
      sourceBuffer.height - 1,
      Math.max(0, Math.floor(((e.clientY - rect.top) * sourceBuffer.height) / rect.height)),
    )
    const p = (y * sourceBuffer.width + x) * 4
    setKeyColor(rgbToHex(sourceBuffer.data.slice(p, p + 3)))
    setPicking(false)
  }

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {})
    setCopiedHex(hex)
    setTimeout(() => setCopiedHex((prev) => (prev === hex ? null : prev)), 1200)
  }

  const handleDownloadPng = async () => {
    if (!previewCanvasRef.current || !processed.imageData) return
    const base =
      (subMode === 'single' ? sourceName : blackBg?.name)?.replace(/\.[^.]+$/, '') || 'sprite'
    downloadBlob(await canvasToPngBlob(previewCanvasRef.current), `${base}-matted.png`)
  }

  const handleDownloadGpl = () => {
    if (!processed.palette.length) return
    const content = buildGimpPalette(processed.palette, sourceName || 'DoGame Palette')
    downloadBlob(new Blob([content], { type: 'text/plain;charset=utf-8' }), 'palette.gpl')
  }

  const handleDownloadJson = () => {
    if (!processed.palette.length) return
    const payload = JSON.stringify(
      { name: sourceName || 'DoGame Palette', count: processed.palette.length, colors: processed.palette },
      null,
      2,
    )
    downloadBlob(new Blob([payload], { type: 'application/json' }), 'palette.json')
  }

  const handleDownloadStrip = async () => {
    if (!processed.palette.length) return
    const strip = renderPaletteStripCanvas(processed.palette, 32)
    downloadBlob(await canvasToPngBlob(strip), 'palette-strip.png')
  }

  const displayError = errorMsg || processed.error

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr] items-start">
      {/* Left Control Rail */}
      <div className="space-y-3">
        {/* Sub-mode switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-surface-1 p-1">
          <button
            type="button"
            onClick={() => setSubMode('single')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              subMode === 'single'
                ? 'bg-accent/20 text-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tr('色键去背 + 减色', 'Chroma Key + Quantize')}
          </button>
          <button
            type="button"
            onClick={() => setSubMode('double')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              subMode === 'double'
                ? 'bg-accent/20 text-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tr('双背景差值抠图', 'Dual-Backdrop Matte')}
          </button>
        </div>

        {subMode === 'single' ? (
          <>
            <input
              ref={singleInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                handleLoadSingle(e.target.files?.[0])
                e.target.value = ''
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => singleInputRef.current?.click()}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-line-strong bg-surface-1 px-3.5 py-2.5 text-left transition-colors hover:border-accent/60 hover:bg-surface-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">{tr('上传精灵图 / 绿幕素材', 'Upload Sprite / Keying Image')}</div>
                <div className="truncate font-mono text-[13px] text-ink-dim">
                  {sourceName || 'PNG / WebP / JPG'}
                </div>
              </div>
              <Upload className="h-4 w-4 shrink-0 text-accent" />
            </button>

            <ControlCard step="1" title={tr('色键 / 泛洪抠图', 'Chroma / Flood Matte')} subtitle={tr('支持吸管取色、溢色抑制与边缘收缩', 'Eyedropper, despill & edge shrink')}>
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableMatte}
                  onChange={(e) => setEnableMatte(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>{tr('启用背景抠除', 'Enable Background Keying')}</span>
              </label>

              {enableMatte && (
                <>
                  <div className="grid grid-cols-2 gap-1 rounded border border-line bg-surface-0 p-0.5">
                    <button
                      type="button"
                      onClick={() => setMatteMode('flood')}
                      className={`rounded py-1 text-[13px] font-medium ${
                        matteMode === 'flood' ? 'bg-accent/20 text-accent' : 'text-ink-muted'
                      }`}
                    >
                      {tr('边缘泛洪（保留内部）', 'Edge Flood (Keep Inside)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatteMode('global')}
                      className={`rounded py-1 text-[13px] font-medium ${
                        matteMode === 'global' ? 'bg-accent/20 text-accent' : 'text-ink-muted'
                      }`}
                    >
                      {tr('全局色键（绿/蓝幕）', 'Global Key (Green/Blue)')}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={keyColor}
                      onChange={(e) => setKeyColor(e.target.value)}
                      className="h-8 w-10 cursor-pointer rounded border border-line bg-surface-0 p-0.5"
                    />
                    <span className="font-mono text-xs uppercase text-ink">{keyColor}</span>
                    <button
                      type="button"
                      disabled={!sourceBuffer}
                      onClick={() => setPicking((v) => !v)}
                      className={`ml-auto inline-flex items-center gap-1 rounded border px-2 py-1 text-[13px] disabled:opacity-40 ${
                        picking
                          ? 'border-accent bg-accent-dim text-accent'
                          : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Pipette className="h-3 w-3" />
                      <span>{picking ? tr('点击画布…', 'Click canvas…') : tr('吸管取色', 'Eyedropper')}</span>
                    </button>
                  </div>

                  <FieldRow label={tr('色差容差', 'Color Tolerance')} value={`${tolerance}`}>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={tolerance}
                      onChange={(e) => setTolerance(Number(e.target.value))}
                      className="w-full"
                    />
                  </FieldRow>

                  <FieldRow label={tr('羽化过渡', 'Feather')} value={`${feather}`}>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={feather}
                      onChange={(e) => setFeather(Number(e.target.value))}
                      className="w-full"
                    />
                  </FieldRow>

                  <FieldRow label={tr('溢色抑制（消绿/蓝边）', 'Despill (Green/Blue)')} value={`${spillSuppression}%`}>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={spillSuppression}
                      onChange={(e) => setSpillSuppression(Number(e.target.value))}
                      className="w-full"
                    />
                  </FieldRow>

                  <FieldRow label={tr('边缘收缩（去白/黑毛边）', 'Edge Shrink')} value={`${edgeErosion} px`}>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={1}
                      value={edgeErosion}
                      onChange={(e) => setEdgeErosion(Number(e.target.value))}
                      className="w-full"
                    />
                  </FieldRow>

                  <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hardAlpha}
                      onChange={(e) => setHardAlpha(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span>{tr('硬边缘 Alpha 二值化（适合像素美术）', 'Hard Alpha Binarize (Pixel Art)')}</span>
                  </label>
                </>
              )}
            </ControlCard>
          </>
        ) : (
          <ControlCard
            step="1"
            title={tr('双背景差值抠图', 'Dual-Backdrop Difference Matte')}
            subtitle={tr('纯黑底 + 纯白底精确反解半透明 Alpha', 'Exact semi-transparent alpha from black + white pairs')}
          >
            <p className="text-[13px] leading-relaxed text-ink-dim">
              {tr('分别上传同一主体在纯黑底与纯白底上的两张同分辨率图片，通过差值算法精确保留光效、烟雾与半透明材质。', 'Upload the same subject on pure black and pure white backdrops at identical resolution to recover exact alpha for glow, smoke, and translucency.')}
            </p>
            <input
              ref={blackInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleLoadDouble('black', e.target.files?.[0])
                e.target.value = ''
              }}
              className="hidden"
            />
            <input
              ref={whiteInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleLoadDouble('white', e.target.files?.[0])
                e.target.value = ''
              }}
              className="hidden"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => blackInputRef.current?.click()}
                className="flex flex-col items-center gap-1 rounded border border-dashed border-line-strong bg-slate-900 p-3 text-center text-white hover:border-accent/60"
              >
                <Layers className="h-4 w-4 text-ink-muted" />
                <span className="text-[13px] font-medium text-white">{tr('黑底图', 'Black BG')}</span>
                <span className="max-w-full truncate font-mono text-[12px] text-slate-300">
                  {blackBg ? blackBg.name : tr('点击上传', 'Upload')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => whiteInputRef.current?.click()}
                className="flex flex-col items-center gap-1 rounded border border-dashed border-line-strong bg-white p-3 text-center text-slate-900 hover:border-accent/60"
              >
                <Layers className="h-4 w-4 text-ink" />
                <span className="text-[13px] font-medium text-slate-900">{tr('白底图', 'White BG')}</span>
                <span className="max-w-full truncate font-mono text-[12px] text-ink-dim">
                  {whiteBg ? whiteBg.name : tr('点击上传', 'Upload')}
                </span>
              </button>
            </div>

            <FieldRow label={tr('底噪剔除阈值', 'Noise Floor')} value={`${noiseFloor}`}>
              <input
                type="range"
                min={0}
                max={30}
                value={noiseFloor}
                onChange={(e) => setNoiseFloor(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>

            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={doubleHardAlpha}
                onChange={(e) => setDoubleHardAlpha(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>{tr('硬边缘 Alpha 二值化', 'Hard Alpha Binarize')}</span>
            </label>
          </ControlCard>
        )}

        {/* Step 2: OKLab Palette Quantization */}
        <ControlCard step="2" title={tr('色板量化', 'Palette Quantization')} subtitle={tr('保留高饱和点缀色 + 孤立噪点清理', 'Accent preservation + orphan pixel cleanup')}>
          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={enableQuantize}
              onChange={(e) => setEnableQuantize(e.target.checked)}
              className="accent-indigo-600"
            />
            <span>{tr('启用减色量化', 'Enable Color Quantization')}</span>
          </label>

          {enableQuantize && (
            <>
              <FieldRow label={tr('目标色数', 'Target Colors')} value={`${colorCount} ${tr('色', 'colors')}`}>
                <input
                  type="range"
                  min={4}
                  max={128}
                  value={colorCount}
                  onChange={(e) => setColorCount(Number(e.target.value))}
                  className="w-full"
                />
              </FieldRow>
              <div className="flex flex-wrap gap-1">
                {[8, 16, 24, 32, 48, 64].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColorCount(preset)}
                    className={`rounded border px-2 py-0.5 font-mono text-[12px] ${
                      colorCount === preset
                        ? 'border-accent bg-accent-dim text-accent'
                        : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanupIsolated}
                  onChange={(e) => setCleanupIsolated(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>{tr('清理 8-邻域孤立杂色像素', 'Clean 8-neighbor orphan pixels')}</span>
              </label>
            </>
          )}
        </ControlCard>

        {/* Export actions */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={!processed.imageData}
            onClick={handleDownloadPng}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{tr('导出处理后 PNG', 'Export Processed PNG')}</span>
          </button>

          {processed.palette.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={handleDownloadGpl}
                className="rounded border border-line-strong bg-surface-2 py-1.5 font-mono text-[13px] text-ink hover:border-accent/60 hover:text-accent"
              >
                {tr('.GPL 色板', '.GPL Palette')}
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="rounded border border-line-strong bg-surface-2 py-1.5 font-mono text-[13px] text-ink hover:border-accent/60 hover:text-accent"
              >
                .JSON
              </button>
              <button
                type="button"
                onClick={handleDownloadStrip}
                className="rounded border border-line-strong bg-surface-2 py-1.5 font-mono text-[13px] text-ink hover:border-accent/60 hover:text-accent"
              >
                {tr('PNG 色卡', 'PNG Swatch')}
              </button>
            </div>
          )}
        </div>

        {displayError && (
          <p className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-[13px] text-red-300">
            {displayError}
          </p>
        )}
      </div>

      {/* Right Preview + Palette Swatches */}
      <div className="space-y-4">
        <CanvasStage
          title={subMode === 'single' ? tr('去背与减色实时预览', 'Matte & Quantize Live Preview') : tr('双背景差值 Alpha 预览', 'Dual-Backdrop Alpha Preview')}
          meta={
            processed.imageData
              ? `${processed.imageData.width}×${processed.imageData.height}px`
              : tr('等待输入', 'Waiting for input')
          }
          hasContent={Boolean(processed.imageData)}
          minHeightClass="min-h-[400px]"
          onDropFiles={(files) => {
            if (subMode === 'single') handleLoadSingle(files[0])
          }}
          emptyState={
            <div className="flex flex-col items-center gap-2 text-center text-ink-dim">
              <Sparkles className="h-6 w-6 opacity-50" />
              <span className="text-xs">
                {subMode === 'single'
                  ? tr('拖拽图片到此处或点击左侧上传', 'Drop image here or click Upload on the left')
                  : tr('请在左侧分别上传同分辨率的黑底图与白底图', 'Upload matching black-BG and white-BG images on the left')}
              </span>
            </div>
          }
          footerLeft={
            picking
              ? tr('吸管模式：点击画布吸取需要抠除的背景色', 'Eyedropper: click canvas to pick key color')
              : processed.uniqueInput > 0
                ? tr(`原始 ${processed.uniqueInput} 色 → 量化 ${processed.palette.length} 色`, `${processed.uniqueInput} colors → ${processed.palette.length} colors`)
                : tr('实时预览 · 纯浏览器本地计算', 'Live Preview · 100% Local')
          }
          footerRight={subMode === 'double' ? 'DIFF ALPHA' : enableMatte ? matteMode.toUpperCase() : 'RAW'}
        >
          {({ zoom, pixelated }) => (
            <canvas
              ref={previewCanvasRef}
              onClick={handleCanvasPick}
              style={
                processed.imageData && zoom !== 'fit'
                  ? {
                      width: `${processed.imageData.width * zoom}px`,
                      height: `${processed.imageData.height * zoom}px`,
                    }
                  : undefined
              }
              className={`block rounded-xs shadow-[0_0_0_1px_rgba(15,23,42,0.12)] ${
                zoom === 'fit' ? 'max-h-[460px] max-w-full h-auto w-auto' : ''
              } ${pixelated ? 'pixelated' : ''} ${picking ? 'cursor-crosshair' : ''}`}
            />
          )}
        </CanvasStage>

        {/* Extracted Palette Swatches */}
        {processed.palette.length > 0 && (
          <div className="rounded-lg border border-line bg-surface-1 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-mono text-[13px] font-semibold uppercase tracking-wider text-ink-muted">
                {tr(`提取调色板 (${processed.palette.length} 色 · 按明度排序 · 点击复制 HEX)`, `Extracted Palette (${processed.palette.length} colors · sorted by luma · click to copy HEX)`)}
              </span>
              {copiedHex && (
                <span className="inline-flex items-center gap-1 font-mono text-[13px] text-emerald-600">
                  <Check className="h-3 w-3" />
                  {tr('已复制', 'Copied')} {copiedHex}
                </span>
              )}
            </div>
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 md:grid-cols-10">
              {processed.palette.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => handleCopyHex(hex)}
                  title={`${tr('点击复制', 'Copy')} ${hex.toUpperCase()}`}
                  className="group flex flex-col items-center gap-1 rounded border border-line bg-surface-0 p-1 transition-colors hover:border-accent/60"
                >
                  <span
                    className="h-6 w-full rounded-xs shadow-[inset_0_0_0_1px_rgba(15,23,42,0.12)]"
                    style={{ backgroundColor: hex }}
                  />
                  <span className="flex items-center gap-0.5 font-mono text-[11px] text-ink-dim group-hover:text-ink">
                    {hex.slice(1).toUpperCase()}
                    <Copy className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
