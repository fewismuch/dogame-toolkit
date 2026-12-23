import { Suspense, useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Box, ChevronRight, Languages, Moon, ShieldCheck, Sun } from 'lucide-react'
import { EXTERNAL_TOOLS, REGISTERED_TOOLS, findToolById } from './modules/registry.ts'
import { HomePage } from './pages/HomePage.tsx'
import { useTheme } from './core/theme.tsx'
import { useI18n } from './core/i18n.tsx'

function readToolIdFromHash(): string | null {
  const raw = window.location.hash.replace(/^#\/?/, '').trim()
  return raw && findToolById(raw) ? raw : null
}

export function App() {
  const [activeId, setActiveId] = useState<string | null>(() => readToolIdFromHash())
  const { theme, toggleTheme } = useTheme()
  const { lang, toggleLang, tr } = useI18n()

  useEffect(() => {
    const onHashChange = () => setActiveId(readToolIdFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigateTo = useCallback((toolId: string | null) => {
    const nextHash = toolId ? `#/${toolId}` : '#/'
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    }
    setActiveId(toolId)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const activeTool = findToolById(activeId)
  const ActiveComponent = activeTool?.component
  const activeTitle = activeTool ? (lang === 'zh' ? activeTool.name : activeTool.enName) : ''
  const activeSummary = activeTool ? (lang === 'zh' ? activeTool.summary : activeTool.enSummary) : ''

  return (
    <div className="flex min-h-svh flex-col bg-surface-0 text-ink bg-studio-grid">
      {/* Clean Top Navigation Bar (No Left Sidebar) */}
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface-1/90 px-4 backdrop-blur-md md:px-6">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigateTo(null)}
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-left transition-colors hover:text-accent"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white shadow-xs">
              <Box className="h-4 w-4" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-sm font-bold tracking-tight text-ink">
                DOGAME TOOLKIT
              </span>
              <span className="hidden sm:inline font-mono text-[10px] tracking-widest text-ink-dim uppercase">
                v0.2
              </span>
            </div>
          </button>

          {activeTool && (
            <>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-dim" />
              <span className="truncate text-sm font-semibold text-ink">{activeTitle}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeTool && (
            <button
              type="button"
              onClick={() => navigateTo(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-1 px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-accent"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{tr('返回首页', 'Home')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-1 px-2.5 py-1.5 font-mono text-[11px] font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
            title={tr('切换界面语言（中文 / English）', 'Switch language (中文 / English)')}
          >
            <Languages className="h-3.5 w-3.5 text-accent" />
            <span>{lang === 'zh' ? '中 / EN' : 'EN / 中'}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-1 text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
            title={
              theme === 'light'
                ? tr('切换到暗黑模式', 'Switch to Dark Mode')
                : tr('切换到明亮模式', 'Switch to Light Mode')
            }
            aria-label={
              theme === 'light'
                ? tr('切换到暗黑模式', 'Switch to Dark Mode')
                : tr('切换到明亮模式', 'Switch to Light Mode')
            }
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>

          <span
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-medium text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300"
            title={tr(
              '所有处理均在本地浏览器完成，绝不上传服务器',
              'All processing runs locally in your browser with zero uploads',
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>LOCAL ONLY</span>
          </span>
        </div>
      </header>

      {/* Main Content: Either Home Dashboard or Full-Width Tool Workspace */}
      <main className="flex-1">
        {activeTool && ActiveComponent ? (
          <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 md:px-6 md:py-6">
            <div className="border-b border-line pb-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-ink">{activeTitle}</h1>
                  {lang === 'zh' && (
                    <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
                      {activeTool.enName}
                    </span>
                  )}
                </div>
                <p className="text-xs text-ink-muted">{activeSummary}</p>
              </div>
            </div>

            <Suspense
              fallback={
                <div className="flex min-h-[320px] items-center justify-center rounded-xl border border-line bg-surface-1 text-xs text-ink-dim">
                  {tr(`正在加载 ${activeTool.name} 模块…`, `Loading ${activeTool.enName}…`)}
                </div>
              }
            >
              <ActiveComponent />
            </Suspense>
          </div>
        ) : (
          <HomePage
            tools={REGISTERED_TOOLS}
            externalTools={EXTERNAL_TOOLS}
            onSelectTool={(id) => navigateTo(id)}
          />
        )}
      </main>
    </div>
  )
}

export default App
