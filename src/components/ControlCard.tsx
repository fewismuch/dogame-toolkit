import { useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

interface ControlCardProps {
  step?: string
  title: string
  subtitle?: string
  defaultOpen?: boolean
  children: ReactNode
}

export function ControlCard({
  step,
  title,
  subtitle,
  defaultOpen = true,
  children,
}: ControlCardProps) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface-1 shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-2/80"
      >
        <div className="flex items-center gap-2 min-w-0">
          {step && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-accent/25 bg-accent-dim px-1 font-mono text-[12px] font-semibold text-accent">
              {step}
            </span>
          )}
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-ink">{title}</div>
            {subtitle && <div className="truncate text-[13px] text-ink-dim">{subtitle}</div>}
          </div>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-dim transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && (
        <div className="space-y-3 border-t border-line/80 px-3.5 py-3 text-xs">{children}</div>
      )}
    </div>
  )
}

export function FieldRow({
  label,
  value,
  children,
}: {
  label: string
  value?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-ink-muted">{label}</span>
        {value !== undefined && <span className="font-mono text-[13px] text-ink">{value}</span>}
      </div>
      {children}
    </div>
  )
}
