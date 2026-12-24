/* oxlint-disable react/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { ToolCategory } from './toolRegistry.ts'

export type Language = 'zh' | 'en'

interface I18nContextValue {
  lang: Language
  setLang: (lang: Language) => void
  toggleLang: () => void
  /** Inline bilingual helper: tr('中文', 'English') */
  tr: (zh: string, en: string) => string
  categoryLabel: (cat: ToolCategory | '全部') => string
}

const STORAGE_KEY = 'dogame-toolkit-lang'
const I18nContext = createContext<I18nContextValue | null>(null)

const CATEGORY_EN: Record<ToolCategory | '全部', string> = {
  全部: 'All',
  像素处理: 'Pixel Art',
  抠图与色彩: 'Matting & Color',
  动画与图集: 'Sprites & Anim',
  技能特效: '2D Skill VFX',
  光影与材质: 'Lighting & Maps',
  音效合成: 'Audio & SFX',
  地图与关卡: 'Maps & Levels',
}

function readInitialLang(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'zh' || saved === 'en') return saved
  } catch {
    // ignore storage errors
  }
  return 'zh'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLang)

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    try {
      window.localStorage.setItem(STORAGE_KEY, lang)
    } catch {
      // ignore storage errors
    }
  }, [lang])

  const setLang = useCallback((next: Language) => setLangState(next), [])
  const toggleLang = useCallback(
    () => setLangState((prev) => (prev === 'zh' ? 'en' : 'zh')),
    [],
  )
  const tr = useCallback((zh: string, en: string) => (lang === 'zh' ? zh : en), [lang])
  const categoryLabel = useCallback(
    (cat: ToolCategory | '全部') => (lang === 'zh' ? cat : CATEGORY_EN[cat]),
    [lang],
  )

  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang, tr, categoryLabel }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within I18nProvider')
  return ctx
}
