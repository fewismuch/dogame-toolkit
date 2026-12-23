import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent } from 'react'
import JSZip from 'jszip'
import {
  Archive,
  Download,
  Pipette,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react'
import { CanvasStage } from '../../components/CanvasStage.tsx'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import {
  EQUAL_SPACING,
  GridCountMismatchError,
  detectGridBands,
  extractSpacingFromBands,
  hexToRgb,
  pixelateGridImage,
  removeSolidBackground,
  rgbToHex,
} from '../../lib/pixelPerfect.ts'
import type { GridBands, GridSpacing, SampleMethod } from '../../lib/pixelPerfect.ts'
import type { RawImageBuffer } from '../../lib/reduceColors.ts'
import { canvasToPngBlob, downloadBlob } from '../../core/imageUtils.ts'
import { useI18n } from '../../core/i18n.tsx'

const REDUCE_PRESETS = [128, 64, 48, 32, 16] as const

interface PixelGenerationSnapshot {
  image: RawImageBuffer
  columns: number
  rows: number
  tileWidth: number
  tileHeight: number
  spacing: GridSpacing | null
  detection: { backgroundColor: [number, number, number]; tolerance: number }
  color: { saturation: number; contrast: number }
  sampleMethod: SampleMethod
}

export function PixelModule() {
  const { tr } = useI18n()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const sourceCanvasRef = useRef<HTMLCanvasElement>(null)
  const resultCanvasRef = useRef<HTMLCanvasElement>(null)

  const [fileName, setFileName] = useState<string>('')
  const [originalImage, setOriginalImage] = useState<RawImageBuffer | null>(null)
  const [picking, setPicking] = useState(false)

  // Step 1: Background
  const [bgColor, setBgColor] = useState('#ffffff')
  const [removeBg, setRemoveBg] = useState(false)
  const [bgTolerance, setBgTolerance] = useState(16)

  // Step 2: Crop grid
  const [columns, setColumns] = useState(4)
  const [rows, setRows] = useState(4)
  const [autoSpacing, setAutoSpacing] = useState(true)
  const [spacingTolerance, setSpacingTolerance] = useState(16)
  const [manualSpacing, setManualSpacing] = useState<GridSpacing>({ ...EQUAL_SPACING })

  // Step 3: Per-cell pixelation
  const [tileWidth, setTileWidth] = useState(32)
  const [tileHeight, setTileHeight] = useState(32)
  const [sampleMethod, setSampleMethod] = useState<SampleMethod>('center')
  const [saturation, setSaturation] = useState(100)
  const [contrast, setContrast] = useState(100)

  // Result state
  const [resultSize, setResultSize] = useState<{ width: number; height: number } | null>(null)
  const [resultBaseInfo, setResultBaseInfo] = useState('')
  const [activeColorLimit, setActiveColorLimit] = useState(0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ text: string; isError?: boolean }>({
    text: '',
  })

  const lastGenRef = useRef<PixelGenerationSnapshot | null>(null)
  const unreducedRef = useRef<ImageData | null>(null)
  const reducedCacheRef = useRef<Map<number, ImageData>>(new Map())

  const bgRgb = useMemo(() => hexToRgb(bgColor), [bgColor])

  // Compute working image (with optional flood-fill background removal)
  const workingImage = useMemo(() => {
    if (!originalImage) return null
    return removeBg ? removeSolidBackground(originalImage, bgRgb, bgTolerance) : originalImage
  }, [originalImage, removeBg, bgRgb, bgTolerance])

  // Draw source canvas whenever workingImage updates
  useEffect(() => {
    const canvas = sourceCanvasRef.current
    if (!canvas || !workingImage) return
    canvas.width = workingImage.width
    canvas.height = workingImage.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx?.putImageData(
      new ImageData(new Uint8ClampedArray(workingImage.data), workingImage.width, workingImage.height),
      0,
      0,
    )
  }, [workingImage])

  // Compute live crop guide bands
  const guideState = useMemo<{
    bands: GridBands | null
    approximate: boolean
    note: string
    detectedSpacing?: GridSpacing
  }>(() => {
    if (!workingImage) {
      return { bands: null, approximate: false, note: '上传图片后，左侧原图将实时显示裁剪参考线。' }
    }
    if (columns < 1 || rows < 1 || columns > 256 || rows > 256) {
      return { bands: null, approximate: false, note: '原图行列数应为 1–256 的整数。' }
    }
    if (autoSpacing) {
      try {
        const bands = detectGridBands(workingImage, columns, rows, null, {
          backgroundColor: bgRgb,
          tolerance: spacingTolerance,
        })
        return {
          bands,
          approximate: false,
          note: '靛蓝虚线为自动识别的裁剪边界；关闭自动识别可手动微调边距与间隔。',
          detectedSpacing: extractSpacingFromBands(bands, workingImage.width, workingImage.height),
        }
      } catch {
        try {
          const bands = detectGridBands(
            { width: workingImage.width, height: workingImage.height },
            columns,
            rows,
            EQUAL_SPACING,
          )
          return {
            bands,
            approximate: true,
            note: '自动识别数量与设定行列不符，当前以玫红等分线预览；关闭自动识别可手动设定边界。',
          }
        } catch {
          return { bands: null, approximate: false, note: '无法计算参考线，请检查行列数。' }
        }
      }
    } else {
      try {
        const bands = detectGridBands(
          { width: workingImage.width, height: workingImage.height },
          columns,
          rows,
          manualSpacing,
        )
        return {
          bands,
          approximate: false,
          note: '靛蓝虚线为当前手动裁剪边界，暗色区域将被跳过。',
        }
      } catch (err) {
        return {
          bands: null,
          approximate: false,
          note: err instanceof Error ? err.message : '边距与间隔之和过大。',
        }
      }
    }
  }, [workingImage, columns, rows, autoSpacing, bgRgb, spacingTolerance, manualSpacing])

  // Copy detected spacing into manual inputs when toggling off autoSpacing
  const handleToggleAutoSpacing = (checked: boolean) => {
    if (!checked && guideState.detectedSpacing) {
      setManualSpacing(guideState.detectedSpacing)
    }
    setAutoSpacing(checked)
  }

  const loadFile = useCallback((file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      setStatus({ text: '请选择 PNG / JPG / WebP / GIF 图像文件。', isError: true })
      return
    }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const off = document.createElement('canvas')
      off.width = img.naturalWidth
      off.height = img.naturalHeight
      const ctx = off.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, off.width, off.height)
      setOriginalImage({ width: data.width, height: data.height, data: data.data })
      setBgColor(rgbToHex(data.data.slice(0, 3)))
      setFileName(file.name)
      setResultSize(null)
      setResultBaseInfo('')
      setActiveColorLimit(0)
      lastGenRef.current = null
      unreducedRef.current = null
      reducedCacheRef.current.clear()
      setStatus({ text: `已载入 ${file.name}（${data.width}×${data.height}），可调整参数后生成。` })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      setStatus({ text: '无法解码该图片，请确认文件未损坏。', isError: true })
    }
    img.src = url
  }, [])

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    loadFile(e.target.files?.[0])
    e.target.value = ''
  }

  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!picking || !originalImage || !sourceCanvasRef.current) return
    const rect = sourceCanvasRef.current.getBoundingClientRect()
    const x = Math.min(
      originalImage.width - 1,
      Math.max(0, Math.floor(((e.clientX - rect.left) * originalImage.width) / rect.width)),
    )
    const y = Math.min(
      originalImage.height - 1,
      Math.max(0, Math.floor(((e.clientY - rect.top) * originalImage.height) / rect.height)),
    )
    const p = (y * originalImage.width + x) * 4
    const hex = rgbToHex(originalImage.data.slice(p, p + 3))
    setBgColor(hex)
    setPicking(false)
    setStatus({ text: `已从原图吸取背景色：${hex.toUpperCase()}` })
  }

  const handleGenerate = async () => {
    if (!workingImage || busy) return
    const outW = tileWidth * columns
    const outH = tileHeight * rows
    if (outW > 8192 || outH > 8192 || tileWidth * 4 > 8192 || tileHeight * 4 > 8192) {
      setStatus({ text: '输出尺寸过大（上限 8192px），请减小网格数或单格尺寸。', isError: true })
      return
    }

    setBusy(true)
    setActiveColorLimit(0)
    unreducedRef.current = null
    reducedCacheRef.current.clear()
    setStatus({ text: removeBg ? '正在去背景、逐格裁剪并像素化…' : '正在逐格裁剪并像素化…' })

    await new Promise((r) => setTimeout(r, 16))
    try {
      let spacing: GridSpacing | null = autoSpacing ? null : manualSpacing
      let approximate = false
      if (autoSpacing) {
        try {
          detectGridBands(workingImage, columns, rows, null, {
            backgroundColor: bgRgb,
            tolerance: spacingTolerance,
          })
        } catch (err) {
          if (err instanceof GridCountMismatchError) {
            spacing = EQUAL_SPACING
            approximate = true
          } else {
            throw err
          }
        }
      }

      const snapshot: PixelGenerationSnapshot = {
        image: workingImage,
        columns,
        rows,
        tileWidth,
        tileHeight,
        spacing,
        detection: { backgroundColor: bgRgb, tolerance: spacingTolerance },
        color: { saturation, contrast },
        sampleMethod,
      }

      const { canvas: sheet, count } = pixelateGridImage(
        snapshot.image,
        snapshot.columns,
        snapshot.rows,
        snapshot.tileWidth,
        snapshot.tileHeight,
        snapshot.spacing,
        4,
        snapshot.detection,
        snapshot.color,
        snapshot.sampleMethod,
      )

      if (!count) {
        throw new Error('没有检测到有效小图，请检查背景色、容差或裁剪间隔。')
      }

      const outCanvas = resultCanvasRef.current!
      outCanvas.width = sheet.width
      outCanvas.height = sheet.height
      const ctx = outCanvas.getContext('2d', { willReadFrequently: true })!
      ctx.clearRect(0, 0, sheet.width, sheet.height)
      ctx.drawImage(sheet, 0, 0)

      lastGenRef.current = snapshot
      unreducedRef.current = ctx.getImageData(0, 0, sheet.width, sheet.height)
      setResultSize({ width: sheet.width, height: sheet.height })
      const info = `${count} 格 · ${columns}×${rows} · ${sheet.width}×${sheet.height}px`
      setResultBaseInfo(info)
      setStatus({
        text: `${approximate ? '自动识别未匹配设定行列，已按玫红等分线裁剪。' : ''}已生成 ${count} 张 ${tileWidth}×${tileHeight} 像素小图，成品图集 ${sheet.width}×${sheet.height}px。`,
      })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '像素化处理失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  const handleReduceColors = async (limit: number) => {
    const gen = lastGenRef.current
    const outCanvas = resultCanvasRef.current
    if (!gen || !outCanvas || busy || activeColorLimit === limit) return

    const ctx = outCanvas.getContext('2d', { willReadFrequently: true })!
    const cached = reducedCacheRef.current.get(limit)
    if (cached) {
      ctx.putImageData(cached, 0, 0)
      setActiveColorLimit(limit)
      setStatus({ text: `已切换到缓存结果：每格最多 ${limit} 色。` })
      return
    }

    setBusy(true)
    setStatus({ text: `正在将每格减至最多 ${limit} 色并重新采样…` })
    await new Promise((r) => setTimeout(r, 16))
    try {
      const { canvas: sheet } = pixelateGridImage(
        gen.image,
        gen.columns,
        gen.rows,
        gen.tileWidth,
        gen.tileHeight,
        gen.spacing,
        4,
        gen.detection,
        gen.color,
        gen.sampleMethod,
        limit,
      )
      const reduced = sheet.getContext('2d')!.getImageData(0, 0, sheet.width, sheet.height)
      ctx.putImageData(reduced, 0, 0)
      reducedCacheRef.current.set(limit, reduced)
      setActiveColorLimit(limit)
      setStatus({ text: `已完成每格最多 ${limit} 色量化；PNG 与 ZIP 导出将使用当前结果。` })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : '减色失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  const handleRestoreColors = () => {
    if (!unreducedRef.current || !resultCanvasRef.current || busy) return
    resultCanvasRef.current.getContext('2d')!.putImageData(unreducedRef.current, 0, 0)
    setActiveColorLimit(0)
    setStatus({ text: '已还原未减色的像素化结果。' })
  }

  const handleDownloadAtlas = async () => {
    if (!resultCanvasRef.current || !resultSize) return
    const base = fileName.replace(/\.[^.]+$/, '') || 'pixel-atlas'
    const suffix = activeColorLimit ? `-${activeColorLimit}c` : ''
    downloadBlob(await canvasToPngBlob(resultCanvasRef.current), `${base}-pixel-atlas${suffix}.png`)
  }

  const handleDownloadTilesZip = async () => {
    const gen = lastGenRef.current
    const outCanvas = resultCanvasRef.current
    if (!gen || !outCanvas || busy) return
    setBusy(true)
    try {
      const zip = new JSZip()
      const tile = document.createElement('canvas')
      tile.width = gen.tileWidth
      tile.height = gen.tileHeight
      const tCtx = tile.getContext('2d')!
      tCtx.imageSmoothingEnabled = false
      const rDigits = Math.max(2, String(gen.rows).length)
      const cDigits = Math.max(2, String(gen.columns).length)

      for (let r = 0; r < gen.rows; r++) {
        for (let c = 0; c < gen.columns; c++) {
          tCtx.clearRect(0, 0, gen.tileWidth, gen.tileHeight)
          tCtx.drawImage(
            outCanvas,
            c * gen.tileWidth,
            r * gen.tileHeight,
            gen.tileWidth,
            gen.tileHeight,
            0,
            0,
            gen.tileWidth,
            gen.tileHeight,
          )
          const blob = await canvasToPngBlob(tile)
          zip.file(
            `row-${String(r + 1).padStart(rDigits, '0')}_col-${String(c + 1).padStart(cDigits, '0')}.png`,
            blob,
          )
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      const base = fileName.replace(/\.[^.]+$/, '') || 'pixel'
      downloadBlob(zipBlob, `${base}-pixel-tiles.zip`)
      setStatus({ text: `已打包导出 ${gen.rows * gen.columns} 张 ${gen.tileWidth}×${gen.tileHeight} 像素小图 ZIP。` })
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : 'ZIP 导出失败。', isError: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[310px_1fr] items-start">
      {/* Left Control Rail */}
      <div className="space-y-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-line-strong bg-surface-1 px-3.5 py-2.5 text-left transition-colors hover:border-accent/60 hover:bg-surface-2"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">{tr('选择原图 / 图集', 'Select Source / Sheet')}</div>
            <div className="truncate font-mono text-[11px] text-ink-dim">
              {fileName || 'PNG / WebP / JPG / GIF'}
            </div>
          </div>
          <Upload className="h-4 w-4 shrink-0 text-accent" />
        </button>

        {/* Step 1: Background */}
        <ControlCard step="1" title={tr('背景色与去背', 'Background & Keying')} defaultOpen={false}>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border border-line bg-surface-0 p-0.5"
            />
            <span className="font-mono text-xs text-ink uppercase">{bgColor}</span>
            <button
              type="button"
              disabled={!originalImage}
              onClick={() => setPicking((v) => !v)}
              className={`ml-auto inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors disabled:opacity-40 ${
                picking
                  ? 'border-accent bg-accent-dim text-accent'
                  : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
              }`}
            >
              <Pipette className="h-3 w-3" />
              <span>{picking ? tr('点击原图…', 'Click image…') : tr('吸管取色', 'Eyedropper')}</span>
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={removeBg}
              onChange={(e) => setRemoveBg(e.target.checked)}
              className="rounded border-line accent-indigo-600"
            />
            <span>{tr('开启边缘泛洪去背景（原图实时预览）', 'Enable edge-flood background removal')}</span>
          </label>

          <FieldRow label={tr('去背容差', 'Tolerance')} value={`${bgTolerance}`}>
            <input
              type="range"
              min={0}
              max={120}
              disabled={!removeBg}
              value={bgTolerance}
              onChange={(e) => setBgTolerance(Number(e.target.value))}
              className="w-full disabled:opacity-40"
            />
          </FieldRow>
        </ControlCard>

        {/* Step 2: Grid Cropping */}
        <ControlCard step="2" title={tr('裁剪原图网格', 'Source Grid Crop')} defaultOpen={true}>
          <div className="grid grid-cols-2 gap-2">
            <FieldRow label={tr('原图列数', 'Columns')}>
              <input
                type="number"
                min={1}
                max={256}
                value={columns}
                onChange={(e) => setColumns(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
              />
            </FieldRow>
            <FieldRow label={tr('原图行数', 'Rows')}>
              <input
                type="number"
                min={1}
                max={256}
                value={rows}
                onChange={(e) => setRows(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
              />
            </FieldRow>
          </div>

          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={autoSpacing}
              onChange={(e) => handleToggleAutoSpacing(e.target.checked)}
              className="rounded border-line accent-indigo-600"
            />
            <span>{tr('自动识别边缘与行列空白间隔', 'Auto-detect margins & cell gaps')}</span>
          </label>

          {autoSpacing ? (
            <FieldRow label={tr('间隔识别容差', 'Gap Tolerance')} value={`${spacingTolerance}`}>
              <input
                type="range"
                min={0}
                max={120}
                value={spacingTolerance}
                onChange={(e) => setSpacingTolerance(Number(e.target.value))}
                className="w-full"
              />
            </FieldRow>
          ) : (
            <div className="grid grid-cols-2 gap-2 rounded border border-line bg-surface-0/70 p-2">
              {(
                [
                  ['left', tr('左边缘', 'Left')],
                  ['right', tr('右边缘', 'Right')],
                  ['top', tr('上边缘', 'Top')],
                  ['bottom', tr('下边缘', 'Bottom')],
                  ['columnGap', tr('列间隔', 'Col Gap')],
                  ['rowGap', tr('行间隔', 'Row Gap')],
                ] as const
              ).map(([key, label]) => (
                <FieldRow key={key} label={`${label} (px)`}>
                  <input
                    type="number"
                    min={0}
                    value={manualSpacing[key]}
                    onChange={(e) =>
                      setManualSpacing((prev) => ({
                        ...prev,
                        [key]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded border border-line bg-surface-1 px-2 py-1 font-mono text-xs text-ink"
                  />
                </FieldRow>
              ))}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-ink-dim">{guideState.note}</p>
        </ControlCard>

        {/* Step 3: Per-cell pixelation */}
        <ControlCard step="3" title={tr('逐格像素化', 'Per-Cell Pixelation')} defaultOpen={true}>
          <div className="grid grid-cols-2 gap-2">
            <FieldRow label={tr('单格宽度 (px)', 'Tile Width (px)')}>
              <input
                type="number"
                min={2}
                max={256}
                value={tileWidth}
                onChange={(e) => setTileWidth(Math.max(2, Number(e.target.value) || 2))}
                className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
              />
            </FieldRow>
            <FieldRow label={tr('单格高度 (px)', 'Tile Height (px)')}>
              <input
                type="number"
                min={2}
                max={256}
                value={tileHeight}
                onChange={(e) => setTileHeight(Math.max(2, Number(e.target.value) || 2))}
                className="w-full rounded border border-line bg-surface-0 px-2 py-1 font-mono text-xs text-ink"
              />
            </FieldRow>
          </div>

          <FieldRow label={tr('格内取样方式', 'Sampling Mode')}>
            <div className="grid grid-cols-3 gap-1 rounded border border-line bg-surface-0 p-0.5">
              {(
                [
                  ['center', tr('中心', 'Center')],
                  ['median', tr('中位数', 'Median')],
                  ['majority', tr('多数色', 'Majority')],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSampleMethod(val)}
                  className={`rounded py-1 text-[11px] font-medium transition-colors ${
                    sampleMethod === val
                      ? 'bg-accent/20 text-accent'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </FieldRow>

          <FieldRow label={tr('饱和度', 'Saturation')} value={`${saturation}%`}>
            <input
              type="range"
              min={0}
              max={200}
              value={saturation}
              onChange={(e) => setSaturation(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>

          <FieldRow label={tr('对比度', 'Contrast')} value={`${contrast}%`}>
            <input
              type="range"
              min={0}
              max={200}
              value={contrast}
              onChange={(e) => setContrast(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>
        </ControlCard>

        {/* Action buttons */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={!workingImage || busy}
            onClick={handleGenerate}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{busy ? tr('处理中…', 'Processing…') : tr('生成像素图集', 'Generate Pixel Sheet')}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!resultSize || busy}
              onClick={handleDownloadAtlas}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-accent/60 hover:text-accent disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{tr('下载 PNG', 'Download PNG')}</span>
            </button>
            <button
              type="button"
              disabled={!resultSize || busy}
              onClick={handleDownloadTilesZip}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-accent/60 hover:text-accent disabled:opacity-40"
            >
              <Archive className="h-3.5 w-3.5" />
              <span>{tr('小图 ZIP', 'Tiles ZIP')}</span>
            </button>
          </div>
        </div>

        <p
          role="status"
          className={`rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
            status.isError
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300'
              : 'border-line bg-surface-1 text-ink-muted'
          }`}
        >
          {status.text || tr('拖入或选择一张单图 / 图集，调整参数后点击「生成像素图集」。', 'Drop or pick a sprite/sheet, tune settings, then click Generate Pixel Sheet.')}
        </p>
      </div>

      {/* Right Dual Preview Panes */}
      <div className="grid gap-4 xl:grid-cols-2">
        {/* Source Pane with SVG Crop Guide */}
        <CanvasStage
          title={tr('原图与裁剪参考线', 'Source & Crop Guides')}
          meta={workingImage ? `${workingImage.width}×${workingImage.height}px` : tr('未加载', 'No image')}
          hasContent={Boolean(workingImage)}
          minHeightClass="min-h-[380px]"
          onDropFiles={(files) => loadFile(files[0])}
          emptyState={
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-line-strong bg-surface-0/75 px-8 py-10 text-center transition-colors hover:border-accent/60"
            >
              <Upload className="h-6 w-6 text-accent" />
              <div className="text-xs font-medium text-ink">{tr('拖拽图片到此处或点击上传', 'Drop image here or click to upload')}</div>
              <div className="font-mono text-[11px] text-ink-dim">{tr('支持单张像素图或 N×M 精灵图集', 'Supports single sprite or N×M spritesheets')}</div>
            </button>
          }
          footerLeft={picking ? tr('吸管模式：请在画布上点击背景色', 'Eyedropper: click canvas to pick BG') : fileName || tr('等待输入', 'Waiting for input')}
          footerRight={guideState.approximate ? tr('等分参考线', 'Equal Grid') : guideState.bands ? tr('自动网格', 'Auto Grid') : '—'}
        >
          {({ zoom, pixelated }) => {
            const w = workingImage?.width ?? 0
            const h = workingImage?.height ?? 0
            const style = zoom === 'fit' ? undefined : { width: `${w * zoom}px`, height: `${h * zoom}px` }
            return (
              <div
                style={style}
                className={`relative inline-block ${zoom === 'fit' ? 'max-h-[460px] max-w-full' : ''}`}
              >
                <canvas
                  ref={sourceCanvasRef}
                  onClick={handleCanvasClick}
                  style={style}
                  className={`block rounded-xs shadow-[0_0_0_1px_rgba(15,23,42,0.12)] ${
                    zoom === 'fit' ? 'max-h-[460px] max-w-full h-auto w-auto' : ''
                  } ${pixelated ? 'pixelated' : ''} ${picking ? 'cursor-crosshair' : ''}`}
                />
                {guideState.bands && workingImage && (
                  <svg
                    viewBox={`0 0 ${workingImage.width} ${workingImage.height}`}
                    preserveAspectRatio="none"
                    className={`pointer-events-none absolute inset-0 h-full w-full ${
                      guideState.approximate ? 'crop-guide-approx' : ''
                    }`}
                  >
                    {(() => {
                      const rects: { key: string; x: number; y: number; w: number; h: number }[] = []
                      let prevX = 0
                      for (const b of guideState.bands.x) {
                        if (b.start > prevX) {
                          rects.push({
                            key: `mx-${prevX}`,
                            x: prevX,
                            y: 0,
                            w: b.start - prevX,
                            h: workingImage.height,
                          })
                        }
                        prevX = b.end
                      }
                      if (prevX < workingImage.width) {
                        rects.push({
                          key: `mx-end`,
                          x: prevX,
                          y: 0,
                          w: workingImage.width - prevX,
                          h: workingImage.height,
                        })
                      }
                      let prevY = 0
                      for (const b of guideState.bands.y) {
                        if (b.start > prevY) {
                          rects.push({
                            key: `my-${prevY}`,
                            x: 0,
                            y: prevY,
                            w: workingImage.width,
                            h: b.start - prevY,
                          })
                        }
                        prevY = b.end
                      }
                      if (prevY < workingImage.height) {
                        rects.push({
                          key: `my-end`,
                          x: 0,
                          y: prevY,
                          w: workingImage.width,
                          h: workingImage.height - prevY,
                        })
                      }
                      return (
                        <>
                          {rects.map((r) => (
                            <rect
                              key={r.key}
                              x={r.x}
                              y={r.y}
                              width={r.w}
                              height={r.h}
                              className="crop-guide-mask"
                            />
                          ))}
                          {guideState.bands.x.flatMap((b, i) => [
                            <line
                              key={`lx0-${i}`}
                              x1={b.start}
                              y1={0}
                              x2={b.start}
                              y2={workingImage.height}
                              className="crop-guide-line"
                            />,
                            <line
                              key={`lx1-${i}`}
                              x1={b.end}
                              y1={0}
                              x2={b.end}
                              y2={workingImage.height}
                              className="crop-guide-line"
                            />,
                          ])}
                          {guideState.bands.y.flatMap((b, i) => [
                            <line
                              key={`ly0-${i}`}
                              x1={0}
                              y1={b.start}
                              x2={workingImage.width}
                              y2={b.start}
                              className="crop-guide-line"
                            />,
                            <line
                              key={`ly1-${i}`}
                              x1={0}
                              y1={b.end}
                              x2={workingImage.width}
                              y2={b.end}
                              className="crop-guide-line"
                            />,
                          ])}
                        </>
                      )
                    })()}
                  </svg>
                )}
              </div>
            )
          }}
        </CanvasStage>

        {/* Result Pane with OKLab per-tile Color Reduction */}
        <div className="flex flex-col gap-3">
          <CanvasStage
            title={tr('像素化成品', 'Pixelated Output')}
            meta={
              resultBaseInfo
                ? activeColorLimit
                  ? `${resultBaseInfo} · ≤${activeColorLimit}色`
                  : resultBaseInfo
                : tr('等待生成', 'Not generated')
            }
            hasContent={true}
            minHeightClass="min-h-[380px]"
            footerLeft={
              resultSize
                ? `输出 ${resultSize.width}×${resultSize.height}px · 保留原行列位置`
                : tr('点击左侧「生成像素图集」查看结果', 'Click Generate Pixel Sheet on the left')
            }
            footerRight={activeColorLimit ? `${activeColorLimit} COLORS` : 'FULL COLOR'}
          >
            {({ zoom, pixelated }) => (
              <div className="relative flex items-center justify-center">
                <canvas
                  ref={resultCanvasRef}
                  style={
                    resultSize && zoom !== 'fit'
                      ? {
                          width: `${resultSize.width * zoom}px`,
                          height: `${resultSize.height * zoom}px`,
                        }
                      : undefined
                  }
                  className={`${resultSize ? 'block' : 'hidden'} rounded-xs shadow-[0_0_0_1px_rgba(15,23,42,0.12)] ${
                    zoom === 'fit' ? 'max-h-[460px] max-w-full h-auto w-auto' : ''
                  } ${pixelated ? 'pixelated' : ''}`}
                />
                {!resultSize && (
                  <div className="flex flex-col items-center gap-2 text-center text-ink-dim">
                    <Sparkles className="h-6 w-6 opacity-50" />
                    <span className="text-xs">{tr('生成后将在此处显示完美像素图集', 'Generated pixel-perfect sheet appears here')}</span>
                  </div>
                )}
              </div>
            )}
          </CanvasStage>

          {/* Post-generation OKLab Color Reduction Bar */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface-1 px-3 py-2.5">
            <span className="mr-1 font-mono text-[11px] text-ink-dim">{tr('每格减色：', 'Per-Cell Reduce:')}</span>
            {REDUCE_PRESETS.map((limit) => (
              <button
                key={limit}
                type="button"
                disabled={!resultSize || busy}
                onClick={() => handleReduceColors(limit)}
                className={`rounded border px-2 py-1 font-mono text-[11px] transition-colors disabled:opacity-35 ${
                  activeColorLimit === limit
                    ? 'border-accent bg-accent-dim text-accent font-semibold'
                    : 'border-line bg-surface-0 text-ink-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                {limit}{tr('色', 'c')}
              </button>
            ))}
            <button
              type="button"
              disabled={!activeColorLimit || busy}
              onClick={handleRestoreColors}
              className="ml-auto inline-flex items-center gap-1 rounded border border-line bg-surface-0 px-2 py-1 text-[11px] text-ink-muted hover:text-ink disabled:opacity-35"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{tr('还原原色', 'Reset')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
