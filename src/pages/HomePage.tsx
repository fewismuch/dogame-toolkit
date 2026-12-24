import { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronRight, Search, ShieldCheck } from 'lucide-react'
import type { ExternalTool, ToolCategory, ToolPlugin } from '../core/toolRegistry.ts'
import { useI18n } from '../core/i18n.tsx'

interface HomePageProps {
  tools: ToolPlugin[]
  externalTools: ExternalTool[]
  onSelectTool: (id: string) => void
}

export function HomePage({ tools, externalTools, onSelectTool }: HomePageProps) {
  const { lang, tr, categoryLabel } = useI18n()
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<'全部' | ToolCategory>('全部')

  const categories = useMemo(() => {
    const unique = Array.from(new Set(tools.map((t) => t.category)))
    return ['全部', ...unique] as const
  }, [tools])

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tools.filter((tool) => {
      if (activeCategory !== '全部' && tool.category !== activeCategory) return false
      if (!q) return true
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.enName.toLowerCase().includes(q) ||
        tool.summary.toLowerCase().includes(q) ||
        tool.enSummary.toLowerCase().includes(q) ||
        tool.features.some((f) => f.toLowerCase().includes(q)) ||
        tool.enFeatures.some((f) => f.toLowerCase().includes(q))
      )
    })
  }, [tools, activeCategory, query])

  const filteredExternal = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return externalTools
    return externalTools.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.enName.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.enSummary.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.enTags.some((t) => t.toLowerCase().includes(q)),
    )
  }, [externalTools, query])

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-9">
      {/* Compact Hero */}
      <section className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            DoGame Toolkit
          </h1>
          <p className="text-xs leading-relaxed text-ink-muted sm:text-sm">
            {tr(
              '纯浏览器 2D 游戏资产工作台——涵盖像素校正、抠图调色、精灵动画、技能特效、法线贴图、游戏音效与程序化地图，所有本地工具零上传运行。',
              'Browser-native 2D game asset workbench covering pixel art, matting, spritesheets, 2D skill VFX, normal maps, SFX, and procedural maps.',
            )}
          </p>
        </div>

        <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[13px] font-medium text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          {tr(`本地运行 · ${tools.length} 个内置工具`, `Local Only · ${tools.length} Tools`)}
        </span>
      </section>

      {/* Filter & Search Bar */}
      <section className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => {
            const active = activeCategory === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-accent text-white shadow-xs'
                    : 'border border-line bg-surface-1 text-ink-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                {categoryLabel(cat)}
              </button>
            )
          })}
        </div>

        <div className="relative w-full sm:w-60">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr('搜索工具或关键词…', 'Search tools…')}
            className="w-full rounded-lg border border-line bg-surface-1 py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-dim focus:border-accent focus:outline-none"
          />
        </div>
      </section>

      {/* Compact Built-In Tool Cards (3-column grid, zero tag clutter) */}
      {filteredTools.length > 0 ? (
        <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTools.map((tool) => {
            const Icon = tool.icon
            const title = lang === 'zh' ? tool.name : tool.enName
            const summary = lang === 'zh' ? tool.summary : tool.enSummary
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className="group flex flex-col gap-2.5 rounded-xl border border-line bg-surface-1 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent-dim text-accent transition-colors group-hover:bg-accent group-hover:text-white">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
                      <div className="truncate text-[13px] text-ink-dim">
                        {categoryLabel(tool.category)}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-dim transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
                  {summary}
                </p>
              </button>
            )
          })}
        </section>
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-1 py-10 text-center text-xs text-ink-dim">
          {tr(
            `没有匹配「${query}」的工具，试试清空搜索词或切换分类。`,
            `No tools matched "${query}". Try clearing the search or switching categories.`,
          )}
        </div>
      )}

      {/* Compact External Web Tools */}
      {filteredExternal.length > 0 && (
        <section className="space-y-3 pt-1">
          <div className="flex items-center justify-between border-b border-line pb-2">
            <h2 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
              {tr('精选外部工具', 'External Web Tools')}
            </h2>
            <span className="text-[13px] text-ink-dim">
              {tr('新标签页打开', 'Opens in new tab')}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredExternal.map((item) => {
              const Icon = item.icon
              const title = lang === 'zh' ? item.name : item.enName
              const summary = lang === 'zh' ? item.summary : item.enSummary
              const host = item.url.replace(/^https?:\/\//, '').split('/')[0]
              return (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col gap-2 rounded-xl border border-line bg-surface-1 px-3.5 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-muted transition-colors group-hover:border-accent/30 group-hover:bg-accent-dim group-hover:text-accent">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-xs font-semibold text-ink">{title}</h3>
                        <div className="truncate font-mono text-[12px] text-ink-dim">{host}</div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-dim transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" />
                  </div>

                  <p className="line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                    {summary}
                  </p>
                </a>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
