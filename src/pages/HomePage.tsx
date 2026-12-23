import { useMemo, useState } from 'react'
import { ArrowRight, ExternalLink, Search, ShieldCheck, Sparkles } from 'lucide-react'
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
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 md:px-8 md:py-12">
      {/* Hero Banner */}
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-dim px-3 py-1 text-[11px] font-medium text-accent">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{tr('纯浏览器 2D 游戏资产处理工作台', 'Browser-Native 2D Game Asset Workbench')}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            DoGame Toolkit
          </h1>
          <p className="text-sm leading-relaxed text-ink-muted">
            {tr(
              '面向独立游戏与像素美术的模块化工具箱。涵盖完美像素网格校正、色键与双背景抠图、精灵表/GIF/视频序列帧处理、2D 法线贴图、游戏音效合成及程序化地牢生成——所有运算均在本地浏览器完成，零上传、零后端。',
              'A modular browser-only toolkit for indie game devs and pixel artists. Includes pixel-perfect grid alignment, chroma & dual-backdrop matting, spritesheet/GIF/video timeline, 2D normal maps, game SFX synthesis, and procedural dungeon generation—100% local.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-[11px] font-medium text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            {tr(`100% 本地运行 · 已集成 ${tools.length} 个工具`, `100% Local · ${tools.length} Built-in Tools`)}
          </span>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => {
            const active = activeCategory === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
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

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr('搜索工具或能力关键词…', 'Search tools or features…')}
            className="w-full rounded-lg border border-line bg-surface-1 py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-dim focus:border-accent focus:outline-none"
          />
        </div>
      </section>

      {/* Built-In Modular Tool Cards Grid */}
      {filteredTools.length > 0 ? (
        <section className="grid gap-5 sm:grid-cols-2">
          {filteredTools.map((tool) => {
            const Icon = tool.icon
            const title = lang === 'zh' ? tool.name : tool.enName
            const summary = lang === 'zh' ? tool.summary : tool.enSummary
            const features = lang === 'zh' ? tool.features : tool.enFeatures
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className="group flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-accent/20 bg-accent-dim text-accent transition-colors group-hover:bg-accent group-hover:text-white">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-ink">{title}</h2>
                        {lang === 'zh' && (
                          <div className="font-mono text-[11px] text-ink-dim">{tool.enName}</div>
                        )}
                      </div>
                    </div>

                    <span className="shrink-0 rounded-full border border-line bg-surface-0 px-2.5 py-0.5 text-[10px] font-medium text-ink-muted">
                      {categoryLabel(tool.category)}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-ink-muted">{summary}</p>

                  <div className="flex flex-wrap gap-1.5">
                    {features.map((feat) => (
                      <span
                        key={feat}
                        className="rounded-md border border-line/80 bg-surface-0 px-2 py-0.5 text-[11px] text-ink-muted"
                      >
                        {feat}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-end border-t border-line/70 pt-3.5">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition-transform group-hover:translate-x-0.5">
                    <span>{tr('打开工具', 'Open Tool')}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </button>
            )
          })}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface-1 py-12 text-center text-xs text-ink-dim">
          {tr(
            `没有匹配「${query}」的内置工具，试试清空搜索词或切换分类。`,
            `No built-in tools matched "${query}". Try clearing the search or switching categories.`,
          )}
        </div>
      )}

      {/* Curated External Web Tools */}
      {filteredExternal.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-tight text-ink">
                {tr('精选外部工具', 'External Web Tools')}
              </h2>
              <span className="rounded-full border border-line bg-surface-1 px-2 py-0.5 font-mono text-[10px] text-ink-dim">
                {filteredExternal.length}
              </span>
            </div>
            <span className="text-[11px] text-ink-dim">
              {tr('新标签页直接打开第三方在线站点', 'Opens third-party web tools in a new tab')}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredExternal.map((item) => {
              const Icon = item.icon
              const title = lang === 'zh' ? item.name : item.enName
              const summary = lang === 'zh' ? item.summary : item.enSummary
              const tags = lang === 'zh' ? item.tags : item.enTags
              return (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink-muted transition-colors group-hover:border-accent/30 group-hover:bg-accent-dim group-hover:text-accent">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-ink">{title}</h3>
                          {lang === 'zh' && (
                            <div className="truncate font-mono text-[10px] text-ink-dim">
                              {item.enName}
                            </div>
                          )}
                        </div>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-0 px-2 py-0.5 font-mono text-[10px] text-ink-dim">
                        <span>{tr('外链', 'WEB')}</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-ink-muted">{summary}</p>

                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-line/80 bg-surface-0 px-2 py-0.5 text-[10px] text-ink-muted"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-line/70 pt-3">
                    <span className="truncate font-mono text-[10px] text-ink-dim">
                      {item.url.replace(/^https?:\/\//, '')}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent">
                      <span>{tr('打开站点', 'Launch')}</span>
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </div>
                </a>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
