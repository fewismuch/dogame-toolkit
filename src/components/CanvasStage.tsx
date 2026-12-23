import { useRef, useState } from 'react'
import type { DragEvent, ReactNode } from 'react'
import { Grid3X3, ZoomIn } from 'lucide-react'
import { useI18n } from '../core/i18n.tsx'

export type BackdropMode = 'checker' | 'light' | 'gray' | 'dark'
export type ZoomPreset = 'fit' | 1 | 2 | 4 | 8

const ZOOM_PRESETS: ZoomPreset[] = ['fit', 1, 2, 4, 8]

interface CanvasStageProps {
  title: string
  meta?: string
  hasContent: boolean
  emptyState?: ReactNode
  headerRight?: ReactNode
  footerLeft?: ReactNode
  footerRight?: ReactNode
  minHeightClass?: string
  defaultBackdrop?: BackdropMode
  defaultPixelated?: boolean
  onDropFiles?: (files: FileList) => void
  children: (view: {
    zoom: ZoomPreset
    pixelated: boolean
    backdrop: BackdropMode
  }) => ReactNode
}

export function CanvasStage({
  title,
  meta,
  hasContent,
  emptyState,
  headerRight,
  footerLeft,
  footerRight,
  minHeightClass = 'min-h-[320px]',
  defaultBackdrop = 'checker',
  defaultPixelated = true,
  onDropFiles,
  children,
}: CanvasStageProps) {
  const { tr } = useI18n()
  const [zoom, setZoom] = useState<ZoomPreset>('fit')
  const [pixelated, setPixelated] = useState(defaultPixelated)
  const [backdrop, setBackdrop] = useState<BackdropMode>(defaultBackdrop)
  const [isDragging, setIsDragging] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!onDropFiles) return
    event.preventDefault()
    event.stopPropagation()
    if (!isDragging) setIsDragging(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!onDropFiles) return
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!onDropFiles) return
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
    if (event.dataTransfer.files?.length) {
      onDropFiles(event.dataTransfer.files)
    }
  }

  const backdropClass =
    backdrop === 'checker'
      ? 'bg-checkerboard'
      : backdrop === 'light'
        ? 'bg-white'
        : backdrop === 'gray'
          ? 'bg-slate-400'
          : 'bg-slate-900'

  const nextBackdrop = () =>
    setBackdrop((prev) =>
      prev === 'checker'
        ? 'light'
        : prev === 'light'
          ? 'gray'
          : prev === 'gray'
            ? 'dark'
            : 'checker',
    )

  const backdropLabel =
    backdrop === 'checker'
      ? tr('透明格', 'Checker')
      : backdrop === 'light'
        ? tr('纯白', 'White')
        : backdrop === 'gray'
          ? tr('中灰', 'Gray')
          : tr('深黑', 'Dark')

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface-1 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/80 px-3.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-ink">{title}</span>
          {meta && <span className="truncate font-mono text-[13px] text-ink-dim">{meta}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {headerRight}

          <div className="flex items-center rounded-md border border-line bg-surface-1 p-0.5 font-mono text-[12px]">
            <ZoomIn className="mx-1 h-3 w-3 text-ink-dim" />
            {ZOOM_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setZoom(preset)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  zoom === preset
                    ? 'bg-accent text-white font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {preset === 'fit' ? 'FIT' : `${preset}×`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPixelated((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[12px] transition-colors ${
              pixelated
                ? 'border-accent/35 bg-accent-dim text-accent font-semibold'
                : 'border-line bg-surface-1 text-ink-muted hover:text-ink'
            }`}
            title={tr('切换邻近像素采样（Nearest / Linear）', 'Toggle Nearest / Linear pixel sampling')}
          >
            <Grid3X3 className="h-3 w-3" />
            <span>PX</span>
          </button>

          <button
            type="button"
            onClick={nextBackdrop}
            className="rounded-md border border-line bg-surface-1 px-2 py-1 font-mono text-[12px] text-ink-muted hover:text-ink transition-colors"
            title={tr('切换画布底色', 'Cycle canvas backdrop')}
          >
            {backdropLabel}
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div
        ref={stageRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative flex ${minHeightClass} flex-1 items-center justify-center overflow-auto p-4 transition-colors ${backdropClass} ${
          isDragging ? 'ring-2 ring-inset ring-accent' : ''
        }`}
      >
        {hasContent ? children({ zoom, pixelated, backdrop }) : emptyState}

        {isDragging && (
          <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-lg border-2 border-dashed border-accent bg-surface-1/85 backdrop-blur-xs">
            <span className="font-mono text-xs font-semibold tracking-wider text-accent uppercase">
              {tr('释放文件以载入', 'Drop files to load')}
            </span>
          </div>
        )}
      </div>

      {/* Footer */}
      {(footerLeft || footerRight) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-0 px-3.5 py-1.5 font-mono text-[13px] text-ink-dim">
          <div className="truncate">{footerLeft}</div>
          <div className="shrink-0">{footerRight}</div>
        </div>
      )}
    </section>
  )
}
