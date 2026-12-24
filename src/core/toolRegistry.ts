import type { ComponentType, LazyExoticComponent } from 'react'
import type { LucideIcon } from 'lucide-react'

export type ToolCategory =
  | '像素处理'
  | '抠图与色彩'
  | '动画与图集'
  | '技能特效'
  | '光影与材质'
  | '音效合成'
  | '地图与关卡'

/**
 * Self-contained plugin contract for every built-in local tool module.
 * Adding a new tool only requires exporting a ToolPlugin and registering it
 * in src/modules/registry.ts — App shell and HomePage stay completely decoupled.
 */
export interface ToolPlugin {
  id: string
  name: string
  enName: string
  category: ToolCategory
  summary: string
  enSummary: string
  features: string[]
  enFeatures: string[]
  icon: LucideIcon
  component: LazyExoticComponent<ComponentType>
}

/**
 * Curated external web tools opened directly in a new browser tab from HomePage.
 */
export interface ExternalTool {
  id: string
  name: string
  enName: string
  url: string
  summary: string
  enSummary: string
  tags: string[]
  enTags: string[]
  icon: LucideIcon
}
