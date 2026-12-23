import { useState } from 'react'
import { Box, Film, Grid2X2, Palette, Sparkles, Terminal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { DropPreviewShell } from './components/DropPreviewShell.tsx'
import { TOOL_MODULES } from './types/modules.ts'
import type { ToolModuleId } from './types/modules.ts'

const MODULE_ICONS: Record<ToolModuleId, LucideIcon> = {
  pixel: Grid2X2,
  palette: Palette,
  spritesheet: Film,
  normal: Sparkles,
}

export function App() {
  const [activeId, setActiveId] = useState<ToolModuleId>('pixel')
  const activeModule = TOOL_MODULES.find((m) => m.id === activeId) ?? TOOL_MODULES[0]

  return (
    <div className="flex min-h-svh flex-col bg-surface-0 text-ink bg-industrial-grid">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between border-b border-line bg-surface-1/95 px-4 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded border border-accent/40 bg-accent-dim text-accent">
            <Box className="h-4 w-4" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-sm font-semibold tracking-tight text-ink">
              DOGAME TOOLKIT
            </span>
            <span className="hidden sm:inline font-mono text-[10px] tracking-widest text-ink-dim uppercase">
              Workbench v0.1
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-ink-dim">
          <span className="hidden md:inline">
            MODULE / <span className="text-ink-muted uppercase">{activeModule.enLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-line bg-surface-0 px-2 py-0.5 text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            LOCAL ONLY
          </span>
        </div>
      </header>

      {/* Main Shell */}
      <div className="flex flex-1 flex-col md:flex-row">
        {/* Sidebar Navigation (top strip on mobile) */}
        <aside className="shrink-0 border-b border-line bg-surface-1 md:w-56 md:border-b-0 md:border-r">
          <div className="hidden px-3 pt-3 pb-1.5 font-mono text-[10px] tracking-widest text-ink-dim uppercase md:block">
            工具模块
          </div>
          <nav
            aria-label="工具模块导航"
            className="flex gap-1 overflow-x-auto p-2 md:flex-col md:gap-1 md:overflow-visible"
          >
            {TOOL_MODULES.map((mod) => {
              const Icon = MODULE_ICONS[mod.id]
              const isActive = mod.id === activeId
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveId(mod.id)}
                  className={`group flex shrink-0 items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors md:w-full ${
                    isActive
                      ? 'border-accent/40 bg-accent-dim text-ink'
                      : 'border-transparent text-ink-muted hover:border-line hover:bg-surface-2 hover:text-ink'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-accent' : 'text-ink-dim group-hover:text-ink-muted'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium whitespace-nowrap">{mod.label}</span>
                      <span className="hidden font-mono text-[9px] uppercase text-ink-dim md:inline">
                        {mod.enLabel}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </nav>

          <div className="mt-4 hidden border-t border-line px-3 py-3 md:block">
            <div className="font-mono text-[10px] tracking-wider text-ink-dim uppercase">
              部署路径
            </div>
            <div className="mt-1 truncate font-mono text-[11px] text-ink-muted">
              /dogame-toolkit/
            </div>
          </div>
        </aside>

        {/* Active Workspace */}
        <main className="flex-1 p-4 md:p-6">
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            {/* Module Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-semibold tracking-tight text-ink">
                    {activeModule.label}
                  </h1>
                  <span className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-dim">
                    {activeModule.enLabel} · 占位
                  </span>
                </div>
                <p className="text-xs text-ink-muted">{activeModule.summary}</p>
              </div>
            </div>

            {/* Reusable Upload & Pixel Preview Shell */}
            <DropPreviewShell
              key={activeModule.id}
              title={`${activeModule.label} (${activeModule.enLabel})`}
            />

            {/* Migration / Placeholder Notes */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-line bg-surface-1 p-4">
                <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-medium text-accent uppercase">
                  <Terminal className="h-3.5 w-3.5" />
                  接入说明
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {activeModule.migrationNote}
                </p>
              </div>

              <div className="rounded-lg border border-line bg-surface-1 p-4">
                <div className="mb-2 font-mono text-[11px] font-medium text-ink-dim uppercase">
                  规划能力
                </div>
                <ul className="space-y-1.5 text-xs text-ink-muted">
                  {activeModule.plannedCapabilities.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/80" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

export default App
