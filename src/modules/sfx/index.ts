import { lazy } from 'react'
import { Volume2 } from 'lucide-react'
import type { ToolPlugin } from '../../core/toolRegistry.ts'

export const sfxTool: ToolPlugin = {
  id: 'sfx',
  name: '游戏音效台',
  enName: 'Game SFX Studio',
  category: '音效合成',
  summary: '内置 1100+ 纯前端合成音效（游戏反馈 SFX + 物理材质 UI 音效），支持音高/时长/变体微调、波形预览与无损 WAV 导出。',
  enSummary:
    '1,100+ browser-synthesized game SFX and physical-material UI sounds with pitch/duration/variant controls, waveform preview, and WAV export.',
  features: ['274 款游戏音效（每条 4 变体）', '852 款物理材质 UI 音效', '实时波形预览与音高/时长微调', '单条 WAV 与 4 变体 ZIP 导出'],
  enFeatures: [
    '274 Game SFX (4 Variants Each)',
    '852 Physical-Material UI Sounds',
    'Live Waveform, Pitch & Duration Controls',
    'Lossless WAV & 4-Take ZIP Export',
  ],
  icon: Volume2,
  component: lazy(() =>
    import('./SfxModule.tsx').then((m) => ({ default: m.SfxModule })),
  ),
}
