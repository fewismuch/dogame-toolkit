import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Grid3X3, Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { useI18n } from '../core/i18n.tsx'

export type ViewportBackdrop = 'checker' | 'light' | 'gray' | 'dark'

interface PanZoomViewportProps {
  title: string
  meta?: string
  contentWidth: number
  contentHeight: number
  headerRight?: ReactNode
  footerLeft?: ReactNode
  footerRight?: ReactNode
  defaultBackdrop?: ViewportBackdrop
  defaultPixelated?: boolean
  heightClass?: string
  children: (view: { pixelated: boolean }) => ReactNode
}

const MIN_SCALE = 0.25
const MAX_SCALE = 6

export function PanZoomViewport({
  title,
  meta,
  contentWidth,
  contentHeight,
  headerRight,
  footerLeft,
  footerRight,
  defaultBackdrop = 'gray',
  defaultPixelated = false,
  heightClass = 'h-[560px]',
  children,
}: PanZoomViewportProps) {
  const { tr } = useI18n()
  const containerRef = useRef<HTMLDivElement>(null)
  const [pixelated, setPixelated] = useState(defaultPixelated)
  const [backdrop, setBackdrop] = useState<ViewportBackdrop>(defaultBackdrop)
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragStartRef = useRef<{ px: number; py: number; tx: number; ty: number } | null>(null)

  const fitToView = useCallback(() => {
    const el = containerRef.current
    if (!el || !contentWidth || !contentHeight) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const pad = 28
    const availW = Math.max(80, rect.width - pad * 2)
    const availH = Math.max(80, rect.height - pad * 2)
    const scale = Math.max(MIN_SCALE, Math.min(2, Math.min(availW / contentWidth, availH / contentHeight)))
    const x = (rect.width - contentWidth * scale) / 2
    const y = (rect.height - contentHeight * scale) / 2
    setTransform({ scale, x, y })
  }, [contentWidth, contentHeight])

  // Auto-fit when content dimensions change
  useEffect(() => {
    fitToView()
  }, [fitToView])

  // Re-fit on container resize
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => fitToView())
    ro.observe(el)
    return () => ro.disconnect()
  }, [fitToView])

  const zoomAtPoint = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = clientX !== undefined ? clientX - rect.left : rect.width / 2
    const cy = clientY !== undefined ? clientY - rect.top : rect.height / 2

    setTransform((prev) => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor))
      const ratio = nextScale / prev.scale
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      }
    })
  }, [])

  // Trackpad two-finger pan + pinch-to-zoom (ctrlKey on wheel) + Ctrl/Cmd wheel zoom
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch gesture or Ctrl/Cmd + wheel -> smooth zoom around cursor
        const clampedDelta = Math.max(-80, Math.min(80, e.deltaY))
        const factor = Math.exp(-clampedDelta * 0.01)
        zoomAtPoint(factor, e.clientX, e.clientY)
      } else {
        // Trackpad two-finger scroll -> pan smoothly
        setTransform((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }))
      }
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAtPoint])

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    dragStartRef.current = {
      px: e.clientX,
      py: e.clientY,
      tx: transform.x,
      ty: transform.y,
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.px
    const dy = e.clientY - dragStartRef.current.py
    setTransform((prev) => ({
      ...prev,
      x: dragStartRef.current!.tx + dx,
      y: dragStartRef.current!.ty + dy,
    }))
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // ignore if already released
      }
      dragStartRef.current = null
      setDragging(false)
    }
  }

  const backdropClass =
    backdrop === 'checker'
      ? 'bg-checkerboard'
      : backdrop === 'light'
        ? 'bg-white'
        : backdrop === 'gray'
          ? 'bg-slate-200 dark:bg-slate-800'
          : 'bg-slate-900'

  const nextBackdrop = () =>
    setBackdrop((prev) =>
      prev === 'gray' ? 'dark' : prev === 'dark' ? 'light' : prev === 'light' ? 'checker' : 'gray',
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
            <button
              type="button"
              onClick={() => zoomAtPoint(1 / 1.25)}
              className="rounded p-1 text-ink-muted hover:text-ink"
              title={tr('缩小', 'Zoom out')}
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <span className="min-w-[40px] text-center font-semibold text-ink">
              {Math.round(transform.scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomAtPoint(1.25)}
              className="rounded p-1 text-ink-muted hover:text-ink"
              title={tr('放大', 'Zoom in')}
            >
              <ZoomIn className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={fitToView}
              className="ml-0.5 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-ink-muted hover:bg-surface-2 hover:text-ink"
              title={tr('重置并适配画布', 'Fit to viewport')}
            >
              <Maximize2 className="h-2.5 w-2.5" />
              <span>FIT</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPixelated((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[12px] transition-colors ${
              pixelated
                ? 'border-accent/35 bg-accent-dim text-accent font-semibold'
                : 'border-line bg-surface-1 text-ink-muted hover:text-ink'
            }`}
            title={tr('切换邻近像素采样', 'Toggle nearest-neighbor rendering')}
          >
            <Grid3X3 className="h-3 w-3" />
            <span>PX</span>
          </button>

          <button
            type="button"
            onClick={nextBackdrop}
            className="rounded-md border border-line bg-surface-1 px-2 py-1 font-mono text-[12px] text-ink-muted hover:text-ink transition-colors"
            title={tr('切换画布底色', 'Cycle backdrop')}
          >
            {backdropLabel}
          </button>
        </div>
      </div>

      {/* Fixed, Clipped Pan/Zoom Viewport */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={fitToView}
        className={`relative ${heightClass} w-full overflow-hidden select-none touch-none ${backdropClass} ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          style={{
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
            transformOrigin: '0 0',
            width: `${contentWidth}px`,
            height: `${contentHeight}px`,
          }}
          className="will-change-transform"
        >
          {children({ pixelated })}
        </div>

        {/* Subtle gesture hint */}
        <div className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-md border border-line/70 bg-surface-1/85 px-2 py-0.5 font-mono text-[12px] text-ink-dim backdrop-blur-xs">
          {tr('拖拽 / 双指平移 · 捏合 / ⌘滚轮缩放 · 双击复位', 'Drag / 2-finger pan · Pinch / Ctrl+scroll zoom · Double-click fit')}
        </div>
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
