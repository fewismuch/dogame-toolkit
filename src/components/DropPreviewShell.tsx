import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, ReactNode } from 'react'
import { Grid3X3, ImageIcon, RotateCcw, Upload, ZoomIn } from 'lucide-react'

export interface UploadedImageInfo {
  file: File
  url: string
  width: number
  height: number
}

interface DropPreviewShellProps {
  title: string
  accept?: string
  placeholderHint?: string
  onImageChange?: (image: UploadedImageInfo | null) => void
  controls?: ReactNode
}

type ZoomLevel = 'fit' | 1 | 2 | 4 | 8
type BackdropMode = 'checker' | 'dark' | 'gray'

const ZOOM_OPTIONS: ZoomLevel[] = ['fit', 1, 2, 4, 8]

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function DropPreviewShell({
  title,
  accept = 'image/png,image/webp,image/gif,image/jpeg',
  placeholderHint = '拖拽 PNG / WebP / GIF 到此处，或点击选择文件',
  onImageChange,
  controls,
}: DropPreviewShellProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [image, setImage] = useState<UploadedImageInfo | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<ZoomLevel>('fit')
  const [pixelated, setPixelated] = useState(true)
  const [backdrop, setBackdrop] = useState<BackdropMode>('checker')

  const revokeUrl = useCallback((info: UploadedImageInfo | null) => {
    if (info) {
      URL.revokeObjectURL(info.url)
    }
  }, [])

  useEffect(() => {
    return () => {
      revokeUrl(image)
    }
  }, [image, revokeUrl])

  const loadFile = useCallback(
    (file: File | undefined) => {
      if (!file) return
      if (!file.type.startsWith('image/')) {
        setError('仅支持图像文件（PNG、WebP、GIF、JPEG）')
        return
      }
      setError(null)
      const url = URL.createObjectURL(file)
      const probe = new Image()
      probe.onload = () => {
        const next: UploadedImageInfo = {
          file,
          url,
          width: probe.naturalWidth,
          height: probe.naturalHeight,
        }
        setImage((prev) => {
          revokeUrl(prev)
          return next
        })
        onImageChange?.(next)
      }
      probe.onerror = () => {
        URL.revokeObjectURL(url)
        setError('无法解码该图像文件，请确认文件未损坏')
      }
      probe.src = url
    },
    [onImageChange, revokeUrl],
  )

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
    loadFile(event.dataTransfer.files[0])
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (!isDragging) setIsDragging(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
  }

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    loadFile(event.target.files?.[0])
    event.target.value = ''
  }

  const handleClear = () => {
    setImage((prev) => {
      revokeUrl(prev)
      return null
    })
    setError(null)
    onImageChange?.(null)
  }

  const backdropClass =
    backdrop === 'checker'
      ? 'bg-checkerboard'
      : backdrop === 'gray'
        ? 'bg-[#3f3f46]'
        : 'bg-[#0c0c0f]'

  return (
    <section className="flex flex-col rounded-lg border border-line bg-surface-1 overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 px-3 py-2">
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <ImageIcon className="h-3.5 w-3.5 text-accent" />
          <span className="font-medium text-ink">{title}</span>
          <span className="hidden sm:inline text-ink-dim">· 预览画布</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Zoom selector */}
          <div className="flex items-center rounded border border-line bg-surface-0 p-0.5 font-mono text-[13px]">
            <ZoomIn className="mx-1 h-3 w-3 text-ink-dim" />
            {ZOOM_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setZoom(opt)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  zoom === opt
                    ? 'bg-accent/20 text-accent font-medium'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt === 'fit' ? 'FIT' : `${opt}×`}
              </button>
            ))}
          </div>

          {/* Crisp pixels toggle */}
          <button
            type="button"
            onClick={() => setPixelated((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[13px] transition-colors ${
              pixelated
                ? 'border-accent/40 bg-accent-dim text-accent'
                : 'border-line bg-surface-0 text-ink-muted hover:text-ink'
            }`}
            title="切换邻近像素采样（image-rendering: pixelated）"
          >
            <Grid3X3 className="h-3 w-3" />
            <span>PX</span>
          </button>

          {/* Backdrop selector */}
          <button
            type="button"
            onClick={() =>
              setBackdrop((mode) =>
                mode === 'checker' ? 'dark' : mode === 'dark' ? 'gray' : 'checker',
              )
            }
            className="rounded border border-line bg-surface-0 px-2 py-1 font-mono text-[13px] text-ink-muted hover:text-ink transition-colors"
            title="切换背景底色（棋盘格 / 深黑 / 中灰）"
          >
            {backdrop === 'checker' ? 'BG:透明格' : backdrop === 'dark' ? 'BG:深黑' : 'BG:中灰'}
          </button>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-line-strong bg-surface-3 px-2.5 py-1 text-[13px] font-medium text-ink hover:border-accent/60 hover:text-accent transition-colors"
          >
            <Upload className="h-3 w-3" />
            <span>上传</span>
          </button>

          {image && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded border border-line bg-surface-0 px-2 py-1 text-[13px] text-ink-muted hover:border-red-500/50 hover:text-red-400 transition-colors"
              title="清空当前预览"
            >
              <RotateCcw className="h-3 w-3" />
              <span>清空</span>
            </button>
          )}
        </div>
      </div>

      {/* Main stage */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={`relative flex min-h-[340px] flex-1 items-center justify-center overflow-auto p-6 transition-colors ${backdropClass} ${
          isDragging ? 'ring-2 ring-inset ring-accent bg-accent/5' : ''
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleInputChange}
          className="hidden"
        />

        {image ? (
          <img
            src={image.url}
            alt={image.file.name}
            draggable={false}
            style={
              zoom === 'fit'
                ? undefined
                : { width: `${image.width * zoom}px`, height: `${image.height * zoom}px` }
            }
            className={`max-w-none select-none rounded-sm shadow-[0_0_0_1px_rgba(255,255,255,0.08)] ${
              zoom === 'fit' ? 'max-h-[420px] max-w-full object-contain' : ''
            } ${pixelated ? 'pixelated' : ''}`}
          />
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="group flex w-full max-w-md flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface-0/70 px-6 py-10 text-center transition-colors hover:border-accent/60 hover:bg-surface-1/80"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-muted group-hover:border-accent/40 group-hover:text-accent transition-colors">
              <Upload className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">{placeholderHint}</p>
              <p className="font-mono text-[13px] text-ink-dim">
                纯浏览器本地预览 · 文件不会上传到任何服务器
              </p>
            </div>
          </button>
        )}

        {isDragging && (
          <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded border-2 border-dashed border-accent bg-surface-0/80">
            <span className="font-mono text-xs font-medium tracking-wider text-accent uppercase">
              释放文件以载入像素预览
            </span>
          </div>
        )}
      </div>

      {/* Optional module controls slot */}
      {controls && <div className="border-t border-line bg-surface-1 px-3 py-2.5">{controls}</div>}

      {/* Status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-0 px-3 py-1.5 font-mono text-[13px] text-ink-dim">
        {error ? (
          <span className="text-red-400">{error}</span>
        ) : image ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="truncate max-w-[260px] text-ink-muted" title={image.file.name}>
              {image.file.name}
            </span>
            <span>
              {image.width} × {image.height} px
            </span>
            <span>{formatBytes(image.file.size)}</span>
            <span className="uppercase">{image.file.type.replace('image/', '')}</span>
          </div>
        ) : (
          <span>READY · 等待载入图像资产</span>
        )}
        <span>{pixelated ? 'NEAREST' : 'LINEAR'}</span>
      </div>
    </section>
  )
}
