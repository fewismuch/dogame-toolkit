import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, MouseEvent } from 'react'
import { Download, Sparkles, Sun, Upload } from 'lucide-react'
import { CanvasStage } from '../../components/CanvasStage.tsx'
import { ControlCard, FieldRow } from '../../components/ControlCard.tsx'
import { generateNormalMap, renderLitSprite } from '../../lib/normalMap.ts'
import type { HeightSource } from '../../lib/normalMap.ts'
import { canvasToPngBlob, downloadBlob, hexToRgb } from '../../core/imageUtils.ts'
import type { RawImageBuffer } from '../../core/imageUtils.ts'
import { useI18n } from '../../core/i18n.tsx'

export function NormalMapModule() {
  const { tr } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const normalCanvasRef = useRef<HTMLCanvasElement>(null)
  const litCanvasRef = useRef<HTMLCanvasElement>(null)

  const [fileName, setFileName] = useState('')
  const [source, setSource] = useState<RawImageBuffer | null>(null)

  // Normal map parameters
  const [heightSource, setHeightSource] = useState<HeightSource>('hybrid')
  const [strength, setStrength] = useState(3.2)
  const [blurRadius, setBlurRadius] = useState(1)
  const [invertX, setInvertX] = useState(false)
  const [invertY, setInvertY] = useState(false)
  const [preserveAlpha, setPreserveAlpha] = useState(true)

  // Interactive 2D point light parameters
  const [lightPos, setLightPos] = useState({ x: 0.35, y: 0.3 })
  const [lightZ, setLightZ] = useState(0.45)
  const [ambient, setAmbient] = useState(0.28)
  const [specular, setSpecular] = useState(0.35)
  const [lightColorHex, setLightColorHex] = useState('#ffffff')

  const loadFile = useCallback((file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, c.width, c.height)
      setSource({ width: data.width, height: data.height, data: data.data })
      setFileName(file.name)
      URL.revokeObjectURL(url)
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
  }, [])

  const normalData = useMemo(() => {
    if (!source) return null
    return generateNormalMap(source, {
      strength,
      blurRadius,
      heightSource,
      invertX,
      invertY,
      preserveAlpha,
    })
  }, [source, strength, blurRadius, heightSource, invertX, invertY, preserveAlpha])

  const litData = useMemo(() => {
    if (!source || !normalData) return null
    return renderLitSprite(source, normalData, {
      lightX: lightPos.x,
      lightY: lightPos.y,
      lightZ,
      ambient,
      specular,
      lightColor: hexToRgb(lightColorHex),
    })
  }, [source, normalData, lightPos, lightZ, ambient, specular, lightColorHex])

  useEffect(() => {
    const canvas = normalCanvasRef.current
    if (!canvas || !normalData) return
    canvas.width = normalData.width
    canvas.height = normalData.height
    canvas.getContext('2d')!.putImageData(normalData, 0, 0)
  }, [normalData])

  useEffect(() => {
    const canvas = litCanvasRef.current
    if (!canvas || !litData) return
    canvas.width = litData.width
    canvas.height = litData.height
    canvas.getContext('2d')!.putImageData(litData, 0, 0)
  }, [litData])

  const updateLightFromMouse = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    setLightPos({ x, y })
  }

  const handleDownloadNormal = async () => {
    if (!normalCanvasRef.current || !normalData) return
    const base = fileName.replace(/\.[^.]+$/, '') || 'sprite'
    downloadBlob(await canvasToPngBlob(normalCanvasRef.current), `${base}_normal.png`)
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[310px_1fr] items-start">
      {/* Controls */}
      <div className="space-y-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            loadFile(e.target.files?.[0])
            e.target.value = ''
          }}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-line-strong bg-surface-1 px-3.5 py-2.5 text-left transition-colors hover:border-accent/60 hover:bg-surface-2"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">
              {tr('上传 2D 精灵贴图', 'Upload 2D Sprite')}
            </div>
            <div className="truncate font-mono text-[13px] text-ink-dim">
              {fileName || tr('推荐使用透明背景 PNG', 'Transparent PNG recommended')}
            </div>
          </div>
          <Upload className="h-4 w-4 shrink-0 text-accent" />
        </button>

        <ControlCard
          step="1"
          title={tr('法线解算参数', 'Normal Solver')}
          subtitle={tr('高度场转切线空间法线', 'Height field to tangent-space normal')}
        >
          <FieldRow label={tr('高度场来源', 'Height Source')}>
            <div className="grid grid-cols-3 gap-1 rounded border border-line bg-surface-0 p-0.5">
              {(
                [
                  ['hybrid', tr('混合', 'Hybrid')],
                  ['alpha-bevel', tr('Alpha倒角', 'Alpha Bevel')],
                  ['luminance', tr('亮度', 'Luminance')],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setHeightSource(mode)}
                  className={`rounded py-1 text-[13px] font-medium ${
                    heightSource === mode ? 'bg-accent/20 text-accent' : 'text-ink-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </FieldRow>

          <FieldRow label={tr('凹凸强度', 'Strength')} value={strength.toFixed(1)}>
            <input
              type="range"
              min={0.5}
              max={12}
              step={0.1}
              value={strength}
              onChange={(e) => setStrength(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>

          <FieldRow label={tr('平滑半径', 'Blur Radius')} value={`${blurRadius} px`}>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={blurRadius}
              onChange={(e) => setBlurRadius(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>

          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={invertY}
                onChange={(e) => setInvertY(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>
                {tr('翻转 Y 轴（DirectX 格式；默认 OpenGL / Godot）', 'Invert Y (DirectX; default OpenGL / Godot)')}
              </span>
            </label>
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={invertX}
                onChange={(e) => setInvertX(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>{tr('翻转 X 轴', 'Invert X')}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={preserveAlpha}
                onChange={(e) => setPreserveAlpha(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>{tr('保留原图透明通道', 'Preserve Source Alpha')}</span>
            </label>
          </div>
        </ControlCard>

        <ControlCard
          step="2"
          title={tr('2D 点光源预览', '2D Point-Light Preview')}
          subtitle={tr('在右侧打光画布上移动鼠标照射', 'Move cursor over the lit canvas to inspect')}
        >
          <div className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-accent" />
            <span className="text-[13px] text-ink-muted">{tr('光源颜色', 'Light Color')}</span>
            <input
              type="color"
              value={lightColorHex}
              onChange={(e) => setLightColorHex(e.target.value)}
              className="ml-auto h-7 w-10 cursor-pointer rounded border border-line bg-surface-0 p-0.5"
            />
          </div>

          <FieldRow label={tr('光源高度 Z', 'Light Height Z')} value={lightZ.toFixed(2)}>
            <input
              type="range"
              min={0.1}
              max={1.2}
              step={0.05}
              value={lightZ}
              onChange={(e) => setLightZ(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>

          <FieldRow label={tr('环境光', 'Ambient')} value={`${Math.round(ambient * 100)}%`}>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.02}
              value={ambient}
              onChange={(e) => setAmbient(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>

          <FieldRow label={tr('高光反射', 'Specular')} value={`${Math.round(specular * 100)}%`}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={specular}
              onChange={(e) => setSpecular(Number(e.target.value))}
              className="w-full"
            />
          </FieldRow>
        </ControlCard>

        <button
          type="button"
          disabled={!normalData}
          onClick={handleDownloadNormal}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{tr('导出法线贴图 PNG', 'Export Normal Map PNG')}</span>
        </button>
      </div>

      {/* Right Dual Preview */}
      <div className="grid gap-4 xl:grid-cols-2">
        <CanvasStage
          title={tr('法线贴图输出', 'Normal Map Output')}
          meta={normalData ? `${normalData.width}×${normalData.height}px` : tr('等待上传', 'Waiting for image')}
          hasContent={Boolean(normalData)}
          minHeightClass="min-h-[380px]"
          onDropFiles={(files) => loadFile(files[0])}
          emptyState={
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line-strong bg-surface-0/75 px-8 py-10 text-center hover:border-accent/60"
            >
              <Sparkles className="h-6 w-6 text-accent" />
              <span className="text-xs font-medium text-ink">
                {tr('拖拽精灵 PNG 到此处生成法线', 'Drop sprite PNG here to generate normal map')}
              </span>
              <span className="font-mono text-[13px] text-ink-dim">
                {tr('适配 Godot CanvasTexture Normal Map', 'Ready for Godot CanvasTexture Normal Map')}
              </span>
            </button>
          }
          footerLeft={invertY ? 'DirectX (-Y)' : 'OpenGL / Godot (+Y)'}
          footerRight={heightSource.toUpperCase()}
        >
          {({ zoom, pixelated }) => (
            <canvas
              ref={normalCanvasRef}
              style={
                normalData && zoom !== 'fit'
                  ? {
                      width: `${normalData.width * zoom}px`,
                      height: `${normalData.height * zoom}px`,
                    }
                  : undefined
              }
              className={`block rounded-xs shadow-[0_0_0_1px_rgba(15,23,42,0.12)] ${
                zoom === 'fit' ? 'max-h-[440px] max-w-full h-auto w-auto' : ''
              } ${pixelated ? 'pixelated' : ''}`}
            />
          )}
        </CanvasStage>

        <CanvasStage
          title={tr('2D 点光源实时打光预览', '2D Point-Light Live Preview')}
          meta={`${tr('光源', 'Light')} (${Math.round(lightPos.x * 100)}%, ${Math.round(lightPos.y * 100)}%)`}
          hasContent={Boolean(litData)}
          minHeightClass="min-h-[380px]"
          defaultBackdrop="dark"
          emptyState={
            <div className="flex flex-col items-center gap-2 text-center text-ink-dim">
              <Sun className="h-6 w-6 opacity-50" />
              <span className="text-xs">
                {tr('上传精灵后在此移动鼠标实时测试 2D 光照', 'Upload a sprite and move cursor here to test 2D lighting')}
              </span>
            </div>
          }
          footerLeft={tr('在画布上移动鼠标即可实时拖动光源位置', 'Move cursor on canvas to drag the point light')}
          footerRight="BLINN-PHONG"
        >
          {({ zoom, pixelated }) => (
            <div className="relative inline-block">
              <canvas
                ref={litCanvasRef}
                onMouseMove={updateLightFromMouse}
                onClick={updateLightFromMouse}
                style={
                  litData && zoom !== 'fit'
                    ? {
                        width: `${litData.width * zoom}px`,
                        height: `${litData.height * zoom}px`,
                      }
                    : undefined
                }
                className={`block cursor-crosshair rounded-xs shadow-[0_0_0_1px_rgba(15,23,42,0.12)] ${
                  zoom === 'fit' ? 'max-h-[440px] max-w-full h-auto w-auto' : ''
                } ${pixelated ? 'pixelated' : ''}`}
              />
              {/* Light reticle indicator */}
              <span
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-indigo-300 bg-indigo-500/35 shadow-[0_0_12px_rgba(99,102,241,0.9)]"
                style={{ left: `${lightPos.x * 100}%`, top: `${lightPos.y * 100}%` }}
              />
            </div>
          )}
        </CanvasStage>
      </div>
    </div>
  )
}
