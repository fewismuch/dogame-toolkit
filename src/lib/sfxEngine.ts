/**
 * Unified Web Audio SFX engine wrapping:
 * - plinkfx (game SFX as JSON recipes with synchronous PCM render & WAV encoding)
 * - sonic-flow (UI material-modelled sounds via Web Audio API)
 */

import JSZip from 'jszip'
import { get as getPlinkSound, render as renderPlink, wav as encodeWav } from 'plinkfx'
import type { Layer, Sound as PlinkSound } from 'plinkfx'
import plinkCatalog from 'plinkfx/catalog.json'
import SonicFlow from 'sonic-flow'
import type { PlayOptions as SonicPlayOptions } from 'sonic-flow'

export interface PlinkCatalogEntry {
  name: string
  cat: string
  desc: string
  duration: number
  lufs: number
}

export interface PlinkCategoryInfo {
  id: string
  label: string
  enTitle: string
  count: number
}

const PLINK_CATEGORY_LABELS: Record<string, string> = {
  ui: '界面交互',
  pickup: '拾取道具',
  jump: '跳跃落地',
  hit: '打击受击',
  explosion: '爆炸冲击',
  powerup: '强化升级',
  shoot: '射击激光',
  footstep: '脚步声',
  magic: '魔法技能',
  alert: '提示警告',
  jingle: '短乐句',
  mechanic: '机关门锁',
  world: '场景环境',
  creature: '生物怪物',
  nature: '自然元素',
  card: '卡牌桌游',
  vehicle: '载具机械',
  horror: '悬疑氛围',
  farm: '采集制作',
  scifi: '科幻电子',
  puzzle: '解谜机关',
}

export const PLINK_SOUNDS: PlinkCatalogEntry[] = plinkCatalog.sounds as PlinkCatalogEntry[]

export const PLINK_CATEGORIES: PlinkCategoryInfo[] = Object.entries(plinkCatalog.categories).map(
  ([id, info]) => ({
    id,
    label: PLINK_CATEGORY_LABELS[id] ?? info.title,
    enTitle: info.title,
    count: PLINK_SOUNDS.filter((s) => s.cat === id).length,
  }),
)

// Categorize Sonic's 852 sounds cleanly
const SONIC_ALL_NAMES: string[] = SonicFlow.getSounds()
const SONIC_CORE_SET = new Set(SONIC_ALL_NAMES.slice(0, 26))

export interface SonicSoundEntry {
  name: string
  group: string
}

function classifySonicSound(name: string): string {
  if (SONIC_CORE_SET.has(name)) return '核心交互'
  if (/(click|tap|press|release|hover|toggle|select|check|scroll|swipe|pop)/.test(name)) {
    return '按钮与触控'
  }
  if (/(success|error|warn|alert|notify|confirm|deny|cancel|complete|achieve|celebrate|milestone|info|tip)/.test(name)) {
    return '反馈与提示'
  }
  if (/(glass|wood|felt|bell|stone|metal|ceramic|paper|crystal|marimba|chime|gong)/.test(name)) {
    return '物理材质'
  }
  if (/(open|close|modal|page|menu|drawer|card|window|whoosh|ripple|bloom|sparkle)/.test(name)) {
    return '转场与动效'
  }
  return '扩展拟音'
}

export const SONIC_SOUNDS: SonicSoundEntry[] = SONIC_ALL_NAMES.map((name) => ({
  name,
  group: classifySonicSound(name),
}))

const SONIC_GROUP_EN: Record<string, string> = {
  核心交互: 'Core UI',
  按钮与触控: 'Clicks & Taps',
  反馈与提示: 'Feedback & Alerts',
  物理材质: 'Physical Materials',
  转场与动效: 'Transitions',
  扩展拟音: 'Extended Foley',
}

export const SONIC_GROUPS: { id: string; enLabel: string; count: number }[] = [
  '核心交互',
  '按钮与触控',
  '反馈与提示',
  '物理材质',
  '转场与动效',
  '扩展拟音',
].map((id) => ({
  id,
  enLabel: SONIC_GROUP_EN[id] ?? id,
  count: SONIC_SOUNDS.filter((s) => s.group === id).length,
}))

export interface PlinkRenderParams {
  variant: number // 0..3 (or any integer seed)
  semitones: number // -12..12
  durationScale: number // 0.5..2.0
  sampleRate?: number
}

function transformPlinkSound(
  base: PlinkSound,
  semitones: number,
  durationScale: number,
): PlinkSound {
  const pitchFactor = Math.pow(2, semitones / 12)
  const durFactor = Math.max(0.25, Math.min(3, durationScale))
  const layers: Layer[] = base.layers.map((layer) => {
    const next: Layer = { ...layer }
    if (pitchFactor !== 1) {
      if (typeof next.freq === 'number') next.freq = Math.max(20, next.freq * pitchFactor)
      if (typeof next.to === 'number') next.to = Math.max(20, next.to * pitchFactor)
      if (typeof next.lp === 'number') next.lp = Math.min(20000, Math.max(40, next.lp * pitchFactor))
      if (typeof next.lpTo === 'number') {
        next.lpTo = Math.min(20000, Math.max(40, next.lpTo * pitchFactor))
      }
      if (typeof next.bp === 'number') next.bp = Math.min(20000, Math.max(40, next.bp * pitchFactor))
      if (typeof next.bpTo === 'number') {
        next.bpTo = Math.min(20000, Math.max(40, next.bpTo * pitchFactor))
      }
    }
    if (durFactor !== 1) {
      if (typeof next.at === 'number') next.at = next.at * durFactor
      if (typeof next.a === 'number') next.a = Math.max(0.001, next.a * durFactor)
      if (typeof next.h === 'number') next.h = next.h * durFactor
      if (typeof next.d === 'number') next.d = Math.max(0.005, next.d * durFactor)
      if (typeof next.sweep === 'number') next.sweep = next.sweep * durFactor
      if (typeof next.arpRate === 'number') next.arpRate = Math.max(0.015, next.arpRate * durFactor)
    }
    return next
  })

  return { ...base, layers }
}

export function renderPlinkSamples(
  name: string,
  params: PlinkRenderParams,
): { samples: Float32Array; sampleRate: number } {
  const sampleRate = params.sampleRate ?? 44100
  const base = getPlinkSound(name)
  const tweaked =
    params.semitones === 0 && params.durationScale === 1
      ? base
      : transformPlinkSound(base, params.semitones, params.durationScale)
  const samples = renderPlink(tweaked, { sampleRate, seed: params.variant })
  return { samples, sampleRate }
}

let sharedAudioCtx: AudioContext | null = null
let activeSourceNode: AudioBufferSourceNode | null = null

function getPreviewAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    sharedAudioCtx = new AudioCtx()
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

export function playPcmSamples(samples: Float32Array, sampleRate: number, volume = 1) {
  const ctx = getPreviewAudioContext()
  if (activeSourceNode) {
    try {
      activeSourceNode.stop()
    } catch {
      // ignore already stopped
    }
  }
  const buffer = ctx.createBuffer(1, samples.length, sampleRate)
  buffer.getChannelData(0).set(samples)
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const gain = ctx.createGain()
  gain.gain.value = Math.max(0, Math.min(1, volume))
  src.connect(gain)
  gain.connect(ctx.destination)
  src.start()
  activeSourceNode = src
}

export function samplesToWavBlob(samples: Float32Array, sampleRate = 44100): Blob {
  const bytes = encodeWav(samples, sampleRate)
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' })
}

export function measurePeakDb(samples: Float32Array): number {
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i])
    if (a > peak) peak = a
  }
  if (peak <= 1e-6) return -96
  return 20 * Math.log10(peak)
}

export async function exportPlinkTakesZip(
  name: string,
  params: Omit<PlinkRenderParams, 'variant'>,
  count = 4,
): Promise<Blob> {
  const zip = new JSZip()
  for (let i = 0; i < count; i++) {
    const { samples, sampleRate } = renderPlinkSamples(name, { ...params, variant: i })
    const wavBytes = encodeWav(samples, sampleRate)
    zip.file(`${name}_take${i + 1}.wav`, wavBytes)
  }
  return zip.generateAsync({ type: 'blob' })
}

export async function exportPlinkBatchZip(
  names: string[],
  params: PlinkRenderParams,
): Promise<Blob> {
  const zip = new JSZip()
  for (const name of names) {
    const { samples, sampleRate } = renderPlinkSamples(name, params)
    const wavBytes = encodeWav(samples, sampleRate)
    zip.file(`${name}.wav`, wavBytes)
  }
  return zip.generateAsync({ type: 'blob' })
}

export interface SonicCaptureParams {
  semitones: number
  volume: number
  emphasis: NonNullable<SonicPlayOptions['emphasis']>
  direction: NonNullable<SonicPlayOptions['direction']>
  input: NonNullable<SonicPlayOptions['input']>
}

export function playSonicPreview(name: string, params: SonicCaptureParams) {
  SonicFlow.setPitch(params.semitones)
  SonicFlow.setVolume(params.volume)
  SonicFlow.play(name, {
    volume: params.volume,
    emphasis: params.emphasis,
    direction: params.direction,
    input: params.input,
    force: true,
  })
}

function trimSilence(samples: Float32Array, sampleRate: number): Float32Array {
  const threshold = 0.0008
  let start = 0
  while (start < samples.length && Math.abs(samples[start]) < threshold) {
    start++
  }
  let end = samples.length - 1
  while (end > start && Math.abs(samples[end]) < threshold) {
    end--
  }
  if (start >= end) return samples.slice(0, Math.min(samples.length, Math.floor(sampleRate * 0.1)))
  const padLead = Math.max(0, start - Math.floor(sampleRate * 0.005))
  const padTail = Math.min(samples.length, end + Math.floor(sampleRate * 0.04))
  return samples.slice(padLead, padTail)
}

/**
 * Captures a sonic-flow sound directly from its Web Audio master GainNode as raw PCM.
 */
export function captureSonicSamples(
  name: string,
  params: SonicCaptureParams,
  maxDurationMs = 1350,
): Promise<{ samples: Float32Array; sampleRate: number }> {
  return new Promise((resolve, reject) => {
    const outNode = SonicFlow.getOutput()
    if (!outNode) {
      reject(new Error('当前浏览器不支持 Web Audio API。'))
      return
    }
    const ctx = outNode.context as AudioContext
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }

    const bufferSize = 2048
    const recorder = ctx.createScriptProcessor(bufferSize, 2, 1)
    const silentGain = ctx.createGain()
    silentGain.gain.value = 0

    const chunks: Float32Array[] = []
    let heardSound = false
    let silentSamplesAfterSound = 0
    let finished = false
    const sampleRate = ctx.sampleRate
    const maxSamples = Math.floor((maxDurationMs / 1000) * sampleRate)
    const silenceStopSamples = Math.floor(0.22 * sampleRate)
    let totalRecorded = 0

    const finalize = () => {
      if (finished) return
      finished = true
      try {
        outNode.disconnect(recorder)
        recorder.disconnect()
        silentGain.disconnect()
      } catch {
        // ignore disconnect errors
      }
      const merged = new Float32Array(totalRecorded)
      let offset = 0
      for (const c of chunks) {
        merged.set(c, offset)
        offset += c.length
      }
      resolve({ samples: trimSilence(merged, sampleRate), sampleRate })
    }

    recorder.onaudioprocess = (event) => {
      if (finished) return
      const left = event.inputBuffer.getChannelData(0)
      const right = event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : left
      const mono = new Float32Array(left.length)
      let maxAbs = 0
      for (let i = 0; i < left.length; i++) {
        const s = (left[i] + right[i]) * 0.5
        mono[i] = s
        const a = Math.abs(s)
        if (a > maxAbs) maxAbs = a
      }
      chunks.push(mono)
      totalRecorded += mono.length

      if (maxAbs > 0.002) {
        heardSound = true
        silentSamplesAfterSound = 0
      } else if (heardSound) {
        silentSamplesAfterSound += mono.length
      }

      if (
        totalRecorded >= maxSamples ||
        (heardSound && silentSamplesAfterSound >= silenceStopSamples)
      ) {
        finalize()
      }
    }

    outNode.connect(recorder)
    recorder.connect(silentGain)
    silentGain.connect(ctx.destination)

    // Trigger playback right after connecting recorder
    playSonicPreview(name, params)
    window.setTimeout(finalize, maxDurationMs + 120)
  })
}
