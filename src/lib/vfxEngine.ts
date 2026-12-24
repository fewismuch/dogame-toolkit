import JSZip from 'jszip'
import {
  BACKDROPS,
  PAL,
  PART_GROUPS,
  actBounds,
  actorAlphaOf,
  backdrop,
  clearFrame,
  composite,
  createAct,
  createFrame,
  createFx,
  drawActor,
  effectDuration,
  frameTimes,
  painterFor,
  partGroups,
  rgb,
  stepFx,
  stockActor,
} from '../vendor/pixelfx/core/index.js'
import type {
  PixelFxActor,
  PixelFxFrame,
  PixelFxInstance,
  PixelFxMeta,
  PixelFxModule,
} from '../vendor/pixelfx/core/index.js'
import { categories as RAW_CATEGORIES, effects as RAW_EFFECTS } from '../vendor/pixelfx/fx/index.js'
import RAW_PRESETS from '../vendor/pixelfx/presets.json'
import { canvasToPngBlob } from '../core/imageUtils.ts'
import { encodeFramesToGif } from './spriteFrames.ts'
import type { SpriteFrame } from './spriteFrames.ts'

export type VfxViewMode = 'side' | 'topdown'
export type VfxExportSizeMode = 'trim' | 'native' | '64' | '96' | '128'

export interface VfxPresetConfig {
  opts?: Record<string, unknown>
  flip?: boolean
  angleDeg?: number
  bg?: string
  actor?: boolean
  usePlayer?: boolean
  trim?: boolean
  sizeMode?: VfxExportSizeMode
  duration?: number
  updatedAt?: string
}

export interface ResolvedViewProfile {
  opts: Record<string, unknown>
  flip: boolean
  angleDeg: number
  bg: string
  actor: boolean
  disableAct: boolean
  trim: boolean
}

export interface VfxItem {
  id: string
  cat: string
  name: string
  mod: PixelFxModule
  meta: Required<
    Pick<
      PixelFxMeta,
      'name' | 'desc' | 'size' | 'origin' | 'fps' | 'bg' | 'loop' | 'duration' | 'tags' | 'options'
    >
  > &
    PixelFxMeta
  isScreen: boolean
  hasAct: boolean
  hasPreset: boolean
  supportsPerspective: boolean
  partGroupKeys: string[]
}

export interface VfxCategoryInfo {
  id: string
  name: string
  zhName: string
  blurb: string
  count: number
}

const CATEGORY_ZH: Record<string, string> = {
  moves: '完整招式',
  fire: '火焰',
  explosions: '爆炸',
  water: '水流',
  ice: '冰霜',
  lightning: '雷电',
  scifi: '科幻',
  melee: '近战斩击',
  impacts: '受击反馈',
  projectiles: '弹道投射',
  spawn: '生成与消散',
  arcane: '奥术魔法',
  holy: '神圣治愈',
  shadow: '暗影诅咒',
  status: '状态异常',
  nature: '自然剧毒',
  weather: '天气环境',
  ui: '界面反馈',
  pickups: '拾取掉落',
  transitions: '转场特效',
  critters: '生态小怪',
}

export const VFX_OPTION_HINTS_ZH: Record<string, string> = {
  tempo: '整体播放速度倍率（不改变动作轨迹，仅缩放时长）',
  size: '整体缩放比例（0.4–1.6，1 为默认），保持锚点与落点不变',
  aim: '受击火花/暴击飞溅的瞄准偏移角度（弧度）',
  arc_angle: '旋风斩刀光圆弧的中心朝向角度（度）',
  arc_squash: '刀光圆弧的透视压扁比例（越小越贴地）',
  arrows: '漫画风受击箭头楔形（向中心扎入后回弹）',
  beak: '眩晕小鸟鸟喙颜色',
  beast: '显示/隐藏召唤阵中升起的魔兽剪影',
  beat: '圣光翅膀挥动阶段的持续时长（秒）',
  blaze_life: '爆炸后地面余火的燃烧存续时长倍率',
  bolt_life: '落雷主电弧的停留与消散时长倍率',
  cage: '显示/隐藏能量核心外层的金属约束笼',
  charge: '蓄力阶段的持续时长（秒）',
  climb: '生命光流沿身体向上攀升的时长（秒）',
  clod: '钝击扬起的泥块/碎土颜色',
  coins: '掉落或爆出的金币数量',
  color: '转场遮罩/主色调颜色',
  count: '发射或生成的元素数量（雪花/飞刀/光球等）',
  crack_life: '地面裂纹的留存与淡出时长倍率',
  crack_scale: '地面裂纹的扩散尺寸倍率',
  cracks: '显示/隐藏砸击产生的地面裂纹',
  crystal_amount: '寒冰新星冰晶生成数量倍率',
  crystal_falloff: '冰晶随距离外扩的尺寸衰减程度',
  crystal_inner: '冰晶向内圈延伸的覆盖比例',
  crystal_scale: '冰晶整体高度与粗细倍率',
  cycle: '循环阶段的单周期时长（秒）',
  dark: '暗影/生命窃取的暗色核心色调',
  darken: '落雷瞬间压暗背景以增强闪光对比度',
  debris: '显示/隐藏飞溅的碎石与残骸',
  debris_amount: '飞溅碎块的数量倍率',
  debris_life: '飞溅碎块的存续时长倍率',
  debris_radius: '土块碎屑的扩散半径倍率',
  density: '雨滴/天气粒子的密集程度倍率',
  dissipate: '播放消散/收尾阶段',
  dive: '陨石俯冲下坠的距离（像素）',
  dust: '爆炸/重击扬起的烟尘颜色',
  dust_life: '烟尘消散的时长倍率',
  fade_in: '淡入/起手显现时长（秒）',
  fade_out: '淡出/收尾消散时长（秒）',
  fire_smoke: '火焰拖尾冷却后是否转为黑烟',
  flake_life: '雪花飘散的存续时长倍率',
  flare: '显示/隐藏暴击中心十字耀斑',
  floor: '在特效下方地面绘制受光印记',
  floor_crust: '绘制地面冰霜结壳层',
  floor_glow: '绘制角色脚下地面光晕',
  floor_ring: '绘制角色脚下地面光环',
  fringe: '电磁脉冲边缘色散/紫边颜色',
  from: '数值/血条动画的起始值',
  funnel_spread: '吸魂漏斗两束气流的锥形张角（度，越大越宽）',
  gem: '显示/隐藏黑色水晶容器、落地闪光与环绕光点',
  glint: '显示/隐藏斩击锋芒高光闪烁',
  glow: '叠加发光层与地面光晕',
  glow_life: '地面余光/能量辉光的淡出时长倍率',
  ground: '显示/隐藏闪电与地面的接触火花',
  ground_life: '地面受光/焦痕印记的留存时长倍率',
  halo_rx: '头顶圣光光环的横向半径（像素）',
  halo_ry: '头顶圣光光环的纵向半径（像素，接近 halo_rx 更圆）',
  halo_time: '头顶光环成形阶段的时长（秒）',
  head: '高亮火球核心、日冕与表层微粒',
  height: '火焰柱/旋风从地面升起的高度（像素）',
  hit_ring: '显示/隐藏突刺命中时的冲击小环',
  hold: '持续束缚循环（不自动挣脱）',
  hop: '史莱姆单次跳跃的高度（像素）',
  hot: '开启闪电节点的高温白热内核',
  hover: '悬浮生物离地的悬浮高度（像素）',
  land_y_max: '星落坠落点的最大纵坐标偏移（像素）',
  land_y_min: '星落坠落点的最小纵坐标偏移（像素）',
  ledge: '显示/隐藏瀑布顶部的岩石峭壁边缘',
  length: '水流/冰枪/喷射火焰的有效长度（像素）',
  lines: '受击闪光/冲击帧的放射速度线数量',
  mushroom: '爆炸蘑菇云烟柱的规模倍率',
  nodes: '连锁闪电的跳跃节点数量',
  open: '召唤法阵开启与展开的时长倍率',
  outline: '上勾拳/刀光的外轮廓描边颜色',
  outro: '结束收束阶段的时长（秒）',
  pad: '显示/隐藏传送阵底座平台',
  pool_flat: '脚下持续光池的椭圆扁度（越大越圆）',
  pour: '圣光柱倾泻落下的阶段时长（秒）',
  pour_ring: '圣光着地瞬间扩散光环的椭圆扁度',
  power: '寒冰吐息的强度与浓度倍率',
  radius: '旋风/火球/光环的宽度与半径倍率（1 为默认）',
  rays: '圣光爆发的放射光束条数',
  reach: '火焰喷射/冰刺/新星的最大覆盖距离（像素）',
  ring: '绘制外扩冲击波环',
  ring_angle: '扇形环中心朝向角度（0 为向右）',
  ring_arc: '地面环扇形角度（360 为完整圆环）',
  ring_radius: '地面冲击环扩散半径（像素）',
  ring_reach: '重击地面冲击环最大扩散距离（像素）',
  ring_squash: '地面环透视压扁比例（越小越贴地，1 为正圆）',
  ring_time: '地面冲击环扩张的持续时长（秒）',
  ring_width: '地面冲击环的环带像素宽度',
  rings: '传送阵上升能量环的数量',
  rock: '显示/隐藏炸飞的石块碎片',
  rock_amount: '炸飞石块的数量倍率',
  rock_life: '石块飞溅与弹跳的存续时长倍率',
  round: '召唤阵透视圆润度（越大越接近俯视正圆）',
  scatter: '羽毛飞散阶段的持续时长（秒）',
  scorch: '冲击环经过后在地面留下焦黑痕迹',
  scorch_life: '地面焦痕持续与淡出时长倍率',
  scorch_radius: '地面焦黑区域的半径（像素）',
  scorch_squash: '地面焦黑区域的透视压扁比例',
  shafts: '圣光柱内部细分的光束条数',
  side: '受击闪光的朝向方向（1 向右，-1 向左）',
  silhouette: '瞬移出现/消失时是否保留角色剪影残影',
  slash_angle: '挥砍刀光的倾斜角度（度）',
  smoke: '绘制火焰/爆炸伴生的灰色烟团',
  smoke_amount: '烟雾团的数量倍率',
  smoke_life: '烟雾与蒸汽存续时长倍率',
  smoke_size: '烟雾团的体积缩放倍率',
  soulBody: '显示/隐藏右侧撕出的灵魂体与魂雾',
  source: '显示/隐藏水滴顶部的水源挂珠',
  spark: '显示/隐藏迸射的亮色火花',
  spark_amount: '迸射火花的数量倍率',
  spark_life: '火花飞散的存续时长倍率',
  sparks: '法术爆裂时的火花数量',
  spawn: '播放出现/起手阶段',
  speckle: '孵化蛋壳表面的斑点颜色',
  speed: '拖尾滚动与粒子漂移的模拟速度（像素/秒）',
  splinters: '环绕飞溅的细碎碎片',
  split: '全息/故障转场的 RGB 色彩分离色',
  spread: '吐息/毒雾喷射的锥形扩散角度（弧度）',
  star_life: '星芒闪烁的存续时长倍率',
  starburst: '显示/隐藏暴击中心星芒爆发',
  steam: '狂暴状态喷出的蒸汽颜色',
  stone: '爆炸/陨石飞溅石块的岩石颜色',
  sway: '丝带或受影响目标的左右晃动幅度',
  sweep_angle: '长枪横扫的中心朝向角度（度）',
  sweep_arc: '长枪横扫的扇形弧度倍率',
  tail_length: '彗尾拖曳长度（像素）',
  teeth: '旋转能量飞盘外缘锯齿数量',
  tendrils: '等离子球向外伸展的电弧触须条数',
  to: '血条扣血动画的目标比例（0–1）',
  topdown: '俯视角模式：地面光圈与波纹改为椭圆透视',
  trail_length: '弹道尾迹丝带长度（像素）',
  uniform_crystals: '冰晶分布是否改为均匀环形（关闭则随机错落）',
  veins: '中毒状态地面毒液的暗色脉络颜色',
  warm: '钝击高光边缘的暖色反光色调',
  whip: '显示/隐藏鞭影主抽打轨迹',
  width: '瀑布/传送光柱的横向像素宽度',
  wind: '箭矢破风/消散气流的风痕颜色',
  wings: '光翼展开阶段的持续时长（秒）',
  wingScale: '光翼整体大小缩放倍率',
}

export const VFX_OPTION_HINTS_EN: Record<string, string> = {
  tempo: 'Play faster or slower (same motion, scaled duration).',
  size: 'Overall scale (0.4–1.6; 1 = default), preserving anchor.',
  aim: 'Aim angle offset for impact sparks (radians).',
  arc_angle: 'Center direction of the spin-slash arc (degrees).',
  arc_squash: 'Perspective squash of the slash arc (lower = flatter).',
  arrows: 'Comic ink wedges that jab out from the hit and snap back.',
  beak: 'Color of the stunned birds beak.',
  beast: 'Show or hide the rising summoned beast silhouette.',
  beat: 'Duration of the wing-beat phase (seconds).',
  blaze_life: 'Duration multiplier for lingering ground flames.',
  bolt_life: 'Duration multiplier for the main lightning bolt.',
  cage: 'Show or hide the outer containment cage.',
  charge: 'Duration of the charge-up phase (seconds).',
  climb: 'Duration of the rising life energy phase (seconds).',
  clod: 'Color of kicked-up dirt clods.',
  coins: 'Number of dropped or burst coins.',
  color: 'Primary transition mask or accent color.',
  count: 'Number of emitted elements (flakes, daggers, orbs).',
  crack_life: 'Duration multiplier for ground cracks before fading.',
  crack_scale: 'Scale multiplier for ground crack spread.',
  cracks: 'Show or hide impact ground cracks.',
  crystal_amount: 'Amount multiplier for frost crystals.',
  crystal_falloff: 'Size falloff of outer frost crystals.',
  crystal_inner: 'Inner ring coverage for frost crystals.',
  crystal_scale: 'Overall height and thickness multiplier for frost crystals.',
  cycle: 'Duration of one full loop cycle (seconds).',
  dark: 'Dark core tint for shadow / life-steal.',
  darken: 'Darken the backdrop during the lightning flash.',
  debris: 'Show or hide flying rock debris.',
  debris_amount: 'Amount multiplier for flying debris.',
  debris_life: 'Duration multiplier for flying debris.',
  debris_radius: 'Spread radius multiplier for dirt debris.',
  density: 'Particle density multiplier.',
  dissipate: 'Play the fade-out / dissipate phase.',
  dive: 'Meteor dive drop distance (px).',
  dust: 'Color of kicked-up dust clouds.',
  dust_life: 'Duration multiplier for dust clouds.',
  fade_in: 'Fade-in / appear duration (seconds).',
  fade_out: 'Fade-out / dissipate duration (seconds).',
  fire_smoke: 'Cool tail flames into dark smoke.',
  flake_life: 'Duration multiplier for snowflakes.',
  flare: 'Show or hide the central critical-hit flare.',
  floor: 'Draw lit marks on the ground under the effect.',
  floor_crust: 'Draw frosted ice crust on the ground.',
  floor_glow: 'Draw floor glow pool beneath the actor.',
  floor_ring: 'Draw floor ring beneath the actor.',
  fringe: 'Chromatic fringe color for EMP blast.',
  from: 'Starting value for UI counter / health bar animation.',
  funnel_spread: 'Soul-drain funnel mouth angle in degrees.',
  gem: 'Show or hide the crystal vessel and its glow.',
  glint: 'Show or hide bright slash edge glint.',
  glow: 'Additive light halo and floor light pool.',
  glow_life: 'Duration multiplier for lingering glow.',
  ground: 'Show or hide ground contact sparks.',
  ground_life: 'Duration multiplier for lit ground marks.',
  halo_rx: 'Horizontal radius of the overhead halo (px).',
  halo_ry: 'Vertical radius of the overhead halo (px).',
  halo_time: 'Duration of the halo formation phase (seconds).',
  head: 'White-hot core, corona, and surface motes.',
  height: 'Funnel or pillar height from the ground (px).',
  hit_ring: 'Show or hide the thrust impact ring.',
  hold: 'Hold continuously in a seamless loop without breaking.',
  hop: 'Slime hop height (px).',
  hot: 'Enable white-hot inner core on lightning nodes.',
  hover: 'Hover elevation above the ground (px).',
  land_y_max: 'Maximum landing Y offset for falling stars (px).',
  land_y_min: 'Minimum landing Y offset for falling stars (px).',
  ledge: 'Show or hide the rocky top ledge.',
  length: 'Reach length of the jet, lance, or beam (px).',
  lines: 'Number of radial speed lines.',
  mushroom: 'Scale multiplier for the mushroom smoke column.',
  nodes: 'Number of chain-lightning jump nodes.',
  open: 'Duration multiplier for summon circle opening.',
  outline: 'Outline stroke color.',
  outro: 'Duration of the closing outro phase (seconds).',
  pad: 'Show or hide the teleporter base pad.',
  pool_flat: 'Vertical flatness of the floor light pool.',
  pour: 'Duration of the descending light-beam phase (seconds).',
  pour_ring: 'Vertical flatness of the impact ring.',
  power: 'Intensity multiplier for frost breath.',
  radius: 'Funnel, fireball, or ring radius multiplier (1 = default).',
  rays: 'Number of sunburst light rays.',
  reach: 'Maximum reach distance along the ground (px).',
  ring: 'Draw the expanding shock ring around the blast.',
  ring_angle: 'Arc center direction in degrees (0 = right).',
  ring_arc: 'Arc span of the floor ring in degrees (360 = full circle).',
  ring_radius: 'How far the floor shock ring reaches (px).',
  ring_reach: 'How far the smash shock ring reaches (px).',
  ring_squash: 'Floor ring perspective squash (lower = flatter, 1 = round).',
  ring_time: 'Expansion duration of the shock ring (seconds).',
  ring_width: 'Pixel thickness of the expanding shock ring.',
  rings: 'Number of rising teleporter energy rings.',
  rock: 'Show or hide flying rock chunks.',
  rock_amount: 'Amount multiplier for flying rocks.',
  rock_life: 'Duration multiplier for flying rocks.',
  round: 'Perspective roundness of the summon circle.',
  scatter: 'Duration of the feather-scatter phase (seconds).',
  scorch: 'Draw dark floor scorch where the ring passed.',
  scorch_life: 'How long the floor scorch stays before fading.',
  scorch_radius: 'Radius of the floor scorch mark (px).',
  scorch_squash: 'Perspective squash of the floor scorch mark.',
  shafts: 'Number of light shafts inside the pillar.',
  side: 'Horizontal direction (1 = right, -1 = left).',
  silhouette: 'Show or hide actor afterimage silhouette.',
  slash_angle: 'Tilt angle of the sword slash (degrees).',
  smoke: 'Draw grey smoke puffs cooling from the blast.',
  smoke_amount: 'Amount multiplier for smoke puffs.',
  smoke_life: 'How long smoke stays before thinning.',
  smoke_size: 'Scale multiplier for smoke puffs.',
  soulBody: 'Show or hide the torn soul wisps and heads.',
  source: 'Show or hide the top droplet source.',
  spark: 'Show or hide flying sparks.',
  spark_amount: 'Amount multiplier for sparks.',
  spark_life: 'Duration multiplier for sparks.',
  sparks: 'Number of burst sparks.',
  spawn: 'Play the spawn / appear phase.',
  speckle: 'Shell speckle color.',
  speed: 'Simulation speed for trail scroll and spark drift (px/s).',
  splinters: 'Small orbiting chip splinters.',
  split: 'Chromatic RGB split color.',
  spread: 'Cone spread angle (radians).',
  star_life: 'Duration multiplier for star glints.',
  starburst: 'Show or hide the central starburst.',
  steam: 'Steam puff color.',
  stone: 'Color of flying stone chunks.',
  sway: 'Horizontal sway amplitude.',
  sweep_angle: 'Center bearing of the spear sweep (degrees).',
  sweep_arc: 'Arc span multiplier for the spear sweep.',
  tail_length: 'Comet body and shed tail reach behind the head (px).',
  teeth: 'Number of outer teeth on the energy disc.',
  tendrils: 'Number of electric tendrils.',
  to: 'Target fill ratio for the health bar (0–1).',
  topdown: 'Top-down view: floor glow uses ellipse perspective.',
  trail_length: 'Length of the ribbon trail behind the projectile (px).',
  uniform_crystals: 'Distribute frost crystals evenly in a ring.',
  veins: 'Dark vein color in the poison pool.',
  warm: 'Warm highlight rim tint.',
  whip: 'Show or hide the main whip lash.',
  width: 'Horizontal pixel width of the beam or waterfall.',
  wind: 'Wind streak tint.',
  wings: 'Duration of the wing-spread phase (seconds).',
  wingScale: 'Scale multiplier for the light wings.',
}

export const VFX_PART_GROUP_ZH: Record<string, string> = {
  spark: '火花',
  smoke: '烟雾',
  debris: '碎块',
  ember: '余烬',
  dust: '尘土',
  flash: '闪光',
  droplet: '水滴',
  bubble: '气泡',
  shard: '碎片',
  mote: '微光粒子',
  leaf: '叶片',
  petal: '花瓣',
  snow: '雪花',
  ash: '灰烬',
  feather: '羽毛',
  wisp: '灵火',
  ring: '环波',
  streak: '拖影',
}

export const VFX_PRESETS: Record<string, VfxPresetConfig> = RAW_PRESETS as Record<
  string,
  VfxPresetConfig
>

export const VFX_PALETTES: Array<{ name: string; colors: string[] }> = Object.entries(PAL).map(
  ([name, colors]) => ({ name, colors }),
)

export const VFX_BACKDROPS: string[] = [...BACKDROPS, 'none']

export const VFX_FPS_CHOICES = [10, 12, 15, 30] as const

export const VFX_ANGLE_PRESETS = [0, 45, 90, 135, 180, 225, 270, 315] as const

export const VFX_EFFECTS: VfxItem[] = Object.entries(RAW_EFFECTS).map(([id, mod]) => {
  const meta = {
    fps: 30,
    bg: 'dark',
    loop: false,
    duration: 1,
    tags: [] as string[],
    options: {} as Record<string, unknown>,
    ...mod.meta,
  }
  const normalizedMod: PixelFxModule = { ...mod, meta }
  const isScreen =
    meta.size[0] >= 320 && Math.abs(meta.size[0] / meta.size[1] - 16 / 9) < 0.05
  const opts = meta.options ?? {}
  const supportsPerspective =
    'topdown' in opts || 'ring_squash' in opts || 'floor_ring' in opts || 'floor_glow' in opts

  return {
    id,
    cat: id.split('/')[0],
    name: meta.name,
    mod: normalizedMod,
    meta,
    isScreen,
    hasAct: !!mod.act,
    hasPreset: id in VFX_PRESETS,
    supportsPerspective,
    partGroupKeys: partGroups(normalizedMod),
  }
})

export const VFX_EFFECT_MAP: Record<string, VfxItem> = Object.fromEntries(
  VFX_EFFECTS.map((item) => [item.id, item]),
)

export function isEffectVisibleInMode(fx: VfxItem, mode: VfxViewMode): boolean {
  if (mode === 'topdown') {
    // Full side-view body combo moves are specific to side-scroller games
    return fx.cat !== 'moves'
  }
  return true
}

export function getCategoriesForMode(mode: VfxViewMode): VfxCategoryInfo[] {
  return RAW_CATEGORIES.map((c) => ({
    id: c.id,
    name: c.name,
    zhName: CATEGORY_ZH[c.id] ?? c.name,
    blurb: c.blurb,
    count: VFX_EFFECTS.filter((fx) => fx.cat === c.id && isEffectVisibleInMode(fx, mode)).length,
  })).filter((c) => c.count > 0)
}

/**
 * Resolve the canonical default profile for an effect under a given top-level game perspective tab.
 * - `side`: side-scroller defaults (flat floor line, native ground/sky backdrop, full side-view actor acts)
 * - `topdown`: top-down/2.5D defaults (tuned preset if available, topdown=true, ellipse ring_squash, grid backdrop, no side-view rig)
 */
export function resolveViewProfile(
  fx: VfxItem,
  mode: VfxViewMode,
  usePreset = true,
): ResolvedViewProfile {
  const mOpts = fx.meta.options ?? {}
  if (mode === 'side') {
    const opts: Record<string, unknown> = {}
    if ('topdown' in mOpts && mOpts.topdown !== false) {
      opts.topdown = false
    }
    return {
      opts,
      flip: false,
      angleDeg: 0,
      bg: fx.meta.bg,
      actor: true,
      disableAct: false,
      trim: true,
    }
  }

  // Top-down / 2.5D mode
  const preset = usePreset ? VFX_PRESETS[fx.id] : undefined
  const opts: Record<string, unknown> = preset?.opts ? structuredClone(preset.opts) : {}
  if ('topdown' in mOpts) {
    opts.topdown = true
  }
  if ('ring_squash' in mOpts && opts.ring_squash === undefined) {
    opts.ring_squash = 0.78
  }

  const rawBg = preset?.bg ?? fx.meta.bg
  const topdownBg = rawBg === 'ground' || rawBg === 'sky' ? 'grid' : rawBg

  return {
    opts,
    flip: !!preset?.flip,
    angleDeg: preset?.angleDeg ?? 0,
    bg: topdownBg,
    actor: preset?.actor ?? false,
    disableAct: true,
    trim: preset?.trim ?? true,
  }
}

export function getOptionHint(fx: VfxItem, key: string, lang: 'zh' | 'en'): string {
  const def = fx.meta.options?.[key]
  // Type-aware overrides for keys whose meaning varies by value type across effects
  if (key === 'floor' && typeof def === 'number') {
    return lang === 'zh'
      ? '粒子落地反弹/投影的地面距离（像素，0 为无地面）'
      : 'Ground plane distance below hit center (px; 0 = none).'
  }
  if (key === 'stone' && typeof def === 'boolean') {
    return lang === 'zh' ? '显示/隐藏落水砸起水花的石子' : 'Show or hide the falling stone.'
  }
  if (key === 'smoke' && typeof def === 'string') {
    return lang === 'zh' ? '燃烧升起的烟雾颜色' : 'Color of rising smoke.'
  }
  if (key === 'glow' && typeof def === 'string') {
    return lang === 'zh' ? '中心辉光颜色' : 'Central glow color.'
  }
  if (key === 'dissipate' && typeof def === 'number') {
    return lang === 'zh'
      ? '消散收尾阶段的时长倍率'
      : 'Duration multiplier for the dissipate phase.'
  }
  if (key === 'wind' && typeof def === 'number') {
    return lang === 'zh' ? '消散时横向风力吹散强度' : 'Horizontal wind drift strength.'
  }

  if (lang === 'zh' && VFX_OPTION_HINTS_ZH[key]) return VFX_OPTION_HINTS_ZH[key]
  const local = fx.meta.optionHelp?.[key]
  if (local) return local
  return (lang === 'zh' ? VFX_OPTION_HINTS_ZH[key] : VFX_OPTION_HINTS_EN[key]) ?? ''
}

export type VfxOptionGroupId =
  | 'core'
  | 'floor'
  | 'ring'
  | 'smoke'
  | 'debris'
  | 'spark'
  | 'glow'

export interface VfxOptionGroup {
  id: VfxOptionGroupId
  labelZh: string
  labelEn: string
  /** Optional primary boolean key that toggles this entire layer */
  masterKey?: string
  masterDef?: boolean
  entries: Array<[string, unknown]>
}

const OPTION_GROUP_META: Record<
  VfxOptionGroupId,
  { zh: string; en: string; order: number; masterCandidates: string[] }
> = {
  core: { zh: '核心主体与通用', en: 'Core & General', order: 0, masterCandidates: [] },
  floor: {
    zh: '地面受光层',
    en: 'Ground Layer',
    order: 1,
    masterCandidates: ['floor', 'ground', 'scorch', 'cracks', 'floor_glow', 'floor_ring'],
  },
  ring: {
    zh: '冲击环层',
    en: 'Shock Ring Layer',
    order: 2,
    masterCandidates: ['ring', 'hit_ring'],
  },
  smoke: {
    zh: '烟雾层',
    en: 'Smoke Layer',
    order: 3,
    masterCandidates: ['smoke', 'fire_smoke'],
  },
  debris: {
    zh: '碎石与残骸层',
    en: 'Rocks & Debris Layer',
    order: 4,
    masterCandidates: ['debris', 'rock'],
  },
  spark: {
    zh: '火花层',
    en: 'Sparks Layer',
    order: 5,
    masterCandidates: ['spark'],
  },
  glow: {
    zh: '辉光层',
    en: 'Glow Layer',
    order: 6,
    masterCandidates: ['glow', 'glint', 'flare', 'starburst'],
  },
}

export function classifyOptionGroup(key: string, def?: unknown): VfxOptionGroupId {
  // Numeric `floor` (e.g. spell-hit floor: 24) is a physics bounce height, not a drawable ground layer
  if (key === 'floor' && typeof def === 'number') {
    return 'core'
  }
  if (
    key === 'floor' ||
    key.startsWith('floor_') ||
    key === 'ground' ||
    key.startsWith('ground_') ||
    key === 'scorch' ||
    key.startsWith('scorch_') ||
    key === 'cracks' ||
    key.startsWith('crack_') ||
    key === 'pool_flat'
  ) {
    return 'floor'
  }
  if (key === 'ring' || key.startsWith('ring_') || key === 'hit_ring' || key === 'pour_ring') {
    return 'ring'
  }
  if (
    key === 'smoke' ||
    key.startsWith('smoke_') ||
    key === 'fire_smoke' ||
    key === 'dust' ||
    key.startsWith('dust_') ||
    key === 'steam'
  ) {
    return 'smoke'
  }
  if (
    key === 'rock' ||
    key.startsWith('rock_') ||
    key === 'debris' ||
    key.startsWith('debris_') ||
    key === 'stone' ||
    key === 'clod' ||
    key === 'splinters'
  ) {
    return 'debris'
  }
  if (
    key === 'spark' ||
    key.startsWith('spark_') ||
    key === 'sparks' ||
    key.startsWith('crystal_') ||
    key === 'uniform_crystals' ||
    key === 'flake_life' ||
    key === 'star_life'
  ) {
    return 'spark'
  }
  if (
    key === 'glow' ||
    key === 'glow_life' ||
    key === 'glint' ||
    key === 'flare' ||
    key === 'starburst' ||
    key === 'fringe' ||
    key === 'warm'
  ) {
    return 'glow'
  }
  return 'core'
}

function resolveDynamicGroupLabel(
  gid: VfxOptionGroupId,
  keys: string[],
): { zh: string; en: string } {
  if (gid === 'floor') {
    const hasScorch = keys.some((k) => k === 'scorch' || k.startsWith('scorch_'))
    const hasCrack = keys.some((k) => k === 'cracks' || k.startsWith('crack_'))
    if (hasScorch && hasCrack) return { zh: '地面焦痕与裂纹层', en: 'Ground Scorch & Cracks' }
    if (hasScorch) return { zh: '地面与焦痕层', en: 'Ground & Scorch Layer' }
    if (hasCrack) return { zh: '地面裂纹层', en: 'Ground Cracks Layer' }
    return { zh: '地面受光层', en: 'Ground Layer' }
  }
  if (gid === 'smoke') {
    const hasSmoke = keys.some((k) => k.includes('smoke'))
    const hasDust = keys.some((k) => k.startsWith('dust'))
    if (!hasSmoke && hasDust) return { zh: '烟尘层', en: 'Dust Layer' }
    if (!hasSmoke && keys.includes('steam')) return { zh: '蒸汽层', en: 'Steam Layer' }
    if (hasSmoke && hasDust) return { zh: '烟雾与烟尘层', en: 'Smoke & Dust Layer' }
    return { zh: '烟雾层', en: 'Smoke Layer' }
  }
  if (gid === 'debris') {
    const hasDebris = keys.some((k) => k.startsWith('debris'))
    if (!hasDebris) return { zh: '碎石层', en: 'Rocks Layer' }
    return { zh: '碎石与残骸层', en: 'Rocks & Debris Layer' }
  }
  if (gid === 'spark') {
    if (keys.some((k) => k.startsWith('crystal_') || k === 'uniform_crystals')) {
      return { zh: '冰晶层', en: 'Crystals Layer' }
    }
    if (keys.some((k) => k === 'flake_life' || k === 'star_life')) {
      return { zh: '雪花与星芒层', en: 'Flakes & Stars Layer' }
    }
    return { zh: '火花层', en: 'Sparks Layer' }
  }
  if (gid === 'glow') {
    const hasGlow = keys.some((k) => k.startsWith('glow'))
    if (!hasGlow && keys.includes('glint')) return { zh: '锋芒高光层', en: 'Glint Layer' }
    if (!hasGlow && (keys.includes('flare') || keys.includes('starburst'))) {
      return { zh: '耀斑与星芒层', en: 'Flare & Starburst Layer' }
    }
    return { zh: '辉光层', en: 'Glow Layer' }
  }
  const meta = OPTION_GROUP_META[gid]
  return { zh: meta.zh, en: meta.en }
}

export function groupEffectOptions(entries: Array<[string, unknown]>): VfxOptionGroup[] {
  const buckets = new Map<VfxOptionGroupId, Array<[string, unknown]>>()
  for (const entry of entries) {
    const gid = classifyOptionGroup(entry[0], entry[1])
    const arr = buckets.get(gid)
    if (arr) arr.push(entry)
    else buckets.set(gid, [entry])
  }

  const groups: VfxOptionGroup[] = []
  for (const [gid, items] of buckets.entries()) {
    const meta = OPTION_GROUP_META[gid]
    const labels = resolveDynamicGroupLabel(
      gid,
      items.map(([k]) => k),
    )
    let masterKey: string | undefined
    let masterDef: boolean | undefined
    if (gid !== 'core') {
      for (const cand of meta.masterCandidates) {
        const hit = items.find(([k, v]) => k === cand && typeof v === 'boolean')
        if (hit) {
          masterKey = hit[0]
          masterDef = hit[1] as boolean
          break
        }
      }
    }
    const subEntries = masterKey ? items.filter(([k]) => k !== masterKey) : items
    groups.push({
      id: gid,
      labelZh: labels.zh,
      labelEn: labels.en,
      masterKey,
      masterDef,
      entries: subEntries,
    })
  }

  return groups.sort((a, b) => OPTION_GROUP_META[a.id].order - OPTION_GROUP_META[b.id].order)
}

export function mapLayerIdToFocusTarget(
  layerId: string,
): { optionGroup?: VfxOptionGroupId; partGroup?: string } {
  if (layerId === 'core') return { optionGroup: 'core' }
  if (layerId.startsWith('opt_')) {
    return { optionGroup: classifyOptionGroup(layerId.slice(4)) }
  }
  if (layerId.startsWith('part_')) {
    return { partGroup: layerId.slice(5) }
  }
  return {}
}

export function getPartGroupDescription(key: string, lang: 'zh' | 'en'): string {
  if (lang === 'zh') return VFX_PART_GROUP_ZH[key] ?? PART_GROUPS[key] ?? key
  return PART_GROUPS[key] ?? key
}

export function getPaletteName(palette: unknown): string {
  if (!Array.isArray(palette)) return ''
  const serialized = JSON.stringify(palette)
  const hit = VFX_PALETTES.find((p) => JSON.stringify(p.colors) === serialized)
  return hit?.name ?? ''
}

export function getEffectMetrics(fx: VfxItem, opts: Record<string, unknown>, outFps: number) {
  const duration = effectDuration(fx.meta, fx.mod, opts)
  const { n: frames } = frameTimes(fx.meta, duration, outFps)
  return {
    duration,
    frames,
    simFps: fx.meta.fps,
    width: fx.meta.size[0],
    height: fx.meta.size[1],
    loop: fx.meta.loop,
  }
}

export async function loadCustomActorFromFile(file: File): Promise<PixelFxActor> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(`无法读取角色图片：${file.name}`))
    })
    const cv = document.createElement('canvas')
    cv.width = img.naturalWidth
    cv.height = img.naturalHeight
    const ctx = cv.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0)
    const { data, width: iw, height: ih } = ctx.getImageData(0, 0, cv.width, cv.height)

    let x0 = iw
    let y0 = ih
    let x1 = -1
    let y1 = -1
    for (let y = 0; y < ih; y++) {
      for (let x = 0; x < iw; x++) {
        if (data[(y * iw + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x
          if (y < y0) y0 = y
          if (x > x1) x1 = x
          if (y > y1) y1 = y
        }
      }
    }
    if (x1 < 0) {
      throw new Error('上传的图片完全透明，无法提取角色轮廓。')
    }

    const w = x1 - x0 + 1
    const h = y1 - y0 + 1
    const mask = new Uint8Array(w * h)
    const pixels = new Uint32Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const s = ((y + y0) * iw + x + x0) * 4
        const i = y * w + x
        const a = data[s + 3]
        if (a <= 8) continue
        mask[i] = 1
        pixels[i] = rgb(data[s], data[s + 1], data[s + 2]) >>> 0
      }
    }

    const ax = -Math.floor(w / 2)
    const ay = -h
    return {
      custom: true,
      mask: { w, h, data: mask },
      pixels,
      x: ax,
      y: ay,
      w,
      h,
      k: 2,
      head: [0, ay],
      chest: [0, ay + Math.round(h * 0.4)],
      eyes: [
        [Math.floor(w * 0.45), ay + Math.round(h * 0.12)],
        [Math.floor(w * 0.55), ay + Math.round(h * 0.12)],
      ],
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class VfxPlayer {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  fx: VfxItem
  opts: Record<string, unknown> = {}
  flip = false
  angleDeg = 0
  actor = true
  disableAct = false
  useCustomActor = false
  customActor: PixelFxActor | null = null
  speed = 1
  outFps = 15
  playing = true
  bg: string
  bgBuf: Uint32Array | null = null
  W = 64
  H = 64
  x = 32
  y = 32
  frame!: PixelFxFrame
  img!: ImageData
  inst!: PixelFxInstance
  n = 1
  step = 1 / 15
  fi = 0
  acc = 0
  wait = 0
  dirty = true
  aspect: number
  pad: number
  onFrame?: (fi: number, total: number) => void

  constructor(
    canvas: HTMLCanvasElement,
    fx: VfxItem,
    aspect = 16 / 10,
    pad = 1.5,
    outFps = 15,
    disableAct = false,
  ) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.fx = fx
    this.bg = fx.meta.bg
    this.aspect = aspect
    this.pad = pad
    this.outFps = outFps
    this.disableAct = disableAct
    this.layout(aspect, pad)
  }

  get hasAct(): boolean {
    return this.fx.hasAct && !this.disableAct
  }

  get useAct(): boolean {
    return this.hasAct && !(this.useCustomActor && this.customActor)
  }

  layout(aspect: number, pad: number) {
    this.aspect = aspect
    this.pad = pad
    const acted = this.hasAct
    const center = !!this.fx.meta.center
    const b = acted ? { ...actBounds(this.fx.mod) } : null
    if (b && !center) {
      const foot = this.fx.meta.size[1] - this.fx.meta.origin[1]
      b.y1 = Math.min(b.y1, Math.max(22, foot))
    }
    const [w, h] = b ? [b.x1 - b.x0, b.y1 - b.y0] : this.fx.meta.size
    const [ox, oy] = b ? [-b.x0, -b.y0] : this.fx.meta.origin
    const effPad = acted ? Math.min(pad, 1.1) : pad
    this.W = Math.max(16, Math.ceil(Math.max(w * effPad, h * effPad * aspect)))
    this.H = Math.max(16, Math.ceil(this.W / aspect))
    this.x = Math.floor((this.W - w) / 2) + ox
    this.y =
      acted && !center && b
        ? Math.max(oy + 2, this.H - b.y1 - 2)
        : Math.floor((this.H - h) / 2) + oy
    this.canvas.width = this.W
    this.canvas.height = this.H
    this.frame = createFrame(this.W, this.H)
    this.img = this.ctx.createImageData(this.W, this.H)
    this.setBg(this.bg)
    this.restart()
  }

  setBg(kind: string) {
    this.bg = kind
    this.bgBuf = kind === 'none' ? null : backdrop(kind, this.W, this.H, this.y, this.x)
    this.dirty = true
  }

  private instOpts(): Record<string, unknown> {
    const angleRad = this.angleDeg ? (this.angleDeg * Math.PI) / 180 : 0
    const o: Record<string, unknown> = {
      x: this.x,
      y: this.y,
      flip: this.flip,
      ...(angleRad ? { angle: angleRad } : {}),
      showBody: this.actor,
      ...this.opts,
    }
    if (this.useCustomActor && this.customActor) {
      o.showBody = false
      o.actor = this.customActor
    }
    return o
  }

  private drawStandIn(f: PixelFxFrame, tt: number) {
    const m = this.fx.meta
    const p = painterFor(f).place(this.x, this.y, this.flip)
    if (this.useCustomActor && this.customActor) {
      drawActor(p, this.customActor, 1)
      return
    }
    if (m.actor && this.actor) {
      drawActor(
        p,
        this.inst.options.actor ?? stockActor(m.actor === 2 ? 2 : 1),
        actorAlphaOf(this.fx.mod, tt, this.inst.options),
      )
    }
  }

  restart() {
    this.inst = (this.useAct ? createAct : createFx)(this.fx.mod, this.instOpts())
    const m = this.fx.meta
    const dur = effectDuration(m, this.fx.mod, this.opts)
    const ft = frameTimes(m, dur, this.outFps)
    this.n = ft.n
    this.step = m.loop && !this.useAct ? dur / ft.n : 1 / this.outFps
    this.fi = 0
    this.acc = 0
    this.wait = 0
    this.dirty = true
    this.onFrame?.(0, this.n)
  }

  seekFrame(frameIndex: number) {
    const m = this.fx.meta
    const dur = effectDuration(m, this.fx.mod, this.opts)
    const ft = frameTimes(m, dur, this.outFps)
    const clamped = Math.max(0, Math.min(ft.n - 1, Math.round(frameIndex)))
    this.inst = (this.useAct ? createAct : createFx)(this.fx.mod, this.instOpts())
    this.n = ft.n
    this.step = m.loop && !this.useAct ? dur / ft.n : 1 / this.outFps
    for (let i = 1; i <= clamped; i++) {
      stepFx(this.inst, ft.at(i) - ft.at(i - 1), m.fps)
    }
    this.fi = clamped
    this.acc = 0
    this.wait = 0
    this.render()
    this.onFrame?.(this.fi, this.n)
  }

  tick(dt: number) {
    const m = this.fx.meta
    const step = this.step
    if (this.playing) this.acc = Math.min(this.acc + dt * this.speed, 0.25)
    let moved = false
    while (this.acc >= step) {
      this.acc -= step
      if (!m.loop && (this.useAct ? this.inst.done?.() : this.fi >= this.n - 1)) {
        this.wait += step
        if (this.wait > 0.45) this.restart()
      } else {
        stepFx(this.inst, step, m.fps)
        this.fi = m.loop ? (this.fi + 1) % this.n : Math.min(this.n - 1, this.fi + 1)
        this.onFrame?.(this.fi, this.n)
      }
      moved = true
    }
    if (moved || this.dirty) this.render()
  }

  render() {
    const f = clearFrame(this.frame)
    if (this.useAct) {
      this.inst.draw(f, { body: this.actor, target: true })
      composite(f, this.img.data, this.bgBuf)
      const [sx, sy] = this.inst.shake ?? [0, 0]
      if (sx || sy) this.ctx.clearRect(0, 0, this.W, this.H)
      this.ctx.putImageData(this.img, sx, sy)
      this.dirty = false
      return
    }
    this.inst.draw(f, 'back')
    const m = this.fx.meta
    const dur = effectDuration(m, this.fx.mod, this.opts)
    const tt = m.loop ? this.inst.t % dur : Math.min(this.inst.t, dur)
    if (!this.useCustomActor) this.drawStandIn(f, tt)
    this.inst.draw(f, 'front')
    if (this.useCustomActor && this.customActor) this.drawStandIn(f, tt)
    composite(f, this.img.data, this.bgBuf)
    this.ctx.putImageData(this.img, 0, 0)
    this.dirty = false
  }
}

export interface VfxExportParams {
  fx: VfxItem
  opts: Record<string, unknown>
  flip: boolean
  angleDeg: number
  actor: boolean
  disableAct: boolean
  useCustomActor: boolean
  customActor: PixelFxActor | null
  outFps: number
  sizeMode: VfxExportSizeMode
}

function drawnBox(shots: ImageData[], w: number, h: number): [number, number, number, number] | null {
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (const { data } of shots) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3]) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      }
    }
  }
  if (x1 < 0) return null
  const even = (a: number, b: number, max: number): [number, number] =>
    (b - a + 1) % 2 === 0 ? [a, b] : b + 1 < max ? [a, b + 1] : a > 0 ? [a - 1, b] : [a, b]
  ;[x0, x1] = even(x0, x1, w)
  ;[y0, y1] = even(y0, y1, h)
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
}

interface CapturedSequence {
  shots: ImageData[]
  w: number
  h: number
  ox: number
  oy: number
  duration: number
  actorAlphas: number[]
}

function captureSequence(
  params: VfxExportParams,
  layerMode: 'combined' | 'back' | 'front',
): CapturedSequence {
  const { fx, opts, flip, angleDeg, actor, disableAct, useCustomActor, customActor, outFps } =
    params
  const m = fx.meta
  const useAct =
    fx.hasAct && !disableAct && !(useCustomActor && customActor) && layerMode === 'combined'
  const showBody = actor && !useCustomActor && layerMode === 'combined'
  const angleRad = angleDeg ? (angleDeg * Math.PI) / 180 : 0
  const fxOpts: Record<string, unknown> = {
    ...opts,
    ...(flip ? { flip: true } : {}),
    ...(angleRad ? { angle: angleRad } : {}),
    showBody,
    ...(useCustomActor && customActor ? { actor: customActor } : {}),
  }
  const duration = effectDuration(m, fx.mod, fxOpts)
  const { n, at } = frameTimes(m, duration, outFps)

  let w = m.size[0]
  let h = m.size[1]
  let ox = m.origin[0]
  let oy = m.origin[1]

  if (useAct) {
    const b = { ...actBounds(fx.mod) }
    w = Math.max(16, Math.ceil(b.x1 - b.x0))
    h = Math.max(16, Math.ceil(b.y1 - b.y0))
    ox = -b.x0
    oy = -b.y0
  }

  const frame = createFrame(w, h)
  const inst = useAct
    ? createAct(fx.mod, { x: ox, y: oy, flip, ...fxOpts })
    : createFx(fx.mod, { x: ox, y: oy, ...fxOpts })

  const shots: ImageData[] = []
  const actorAlphas: number[] = []

  for (let i = 0; i < n; i++) {
    if (i > 0) stepFx(inst, at(i) - at(i - 1), m.fps)
    clearFrame(frame)
    const tt = m.loop ? inst.t % duration : Math.min(inst.t, duration)
    actorAlphas.push(actorAlphaOf(fx.mod, tt, inst.options))

    if (useAct) {
      inst.draw(frame, { body: showBody, target: true })
    } else if (layerMode === 'back') {
      inst.draw(frame, 'back')
    } else if (layerMode === 'front') {
      inst.draw(frame, 'front')
    } else {
      inst.draw(frame, 'back')
      if (useCustomActor && customActor) {
        drawActor(painterFor(frame).place(ox, oy, flip), customActor, 1)
      } else if (showBody && m.actor) {
        drawActor(
          painterFor(frame).place(ox, oy, flip),
          inst.options.actor ?? stockActor(m.actor === 2 ? 2 : 1),
          actorAlphas[i],
        )
      }
      inst.draw(frame, 'front')
    }
    const img = new ImageData(w, h)
    composite(frame, img.data, null)
    shots.push(img)
  }

  return { shots, w, h, ox, oy, duration, actorAlphas }
}

interface ExportLayout {
  srcX: number
  srcY: number
  srcW: number
  srcH: number
  cellW: number
  cellH: number
  dstOffsetX: number
  dstOffsetY: number
}

function resolveExportLayout(
  shots: ImageData[],
  w: number,
  h: number,
  sizeMode: VfxExportSizeMode,
): ExportLayout {
  const box = sizeMode === 'native' ? null : drawnBox(shots, w, h)
  const [srcX, srcY, srcW, srcH] = box ?? [0, 0, w, h]
  if (sizeMode === 'trim' || sizeMode === 'native') {
    return {
      srcX,
      srcY,
      srcW,
      srcH,
      cellW: srcW,
      cellH: srcH,
      dstOffsetX: 0,
      dstOffsetY: 0,
    }
  }
  const fixed = Number(sizeMode)
  const cellW = Math.max(fixed, srcW)
  const cellH = Math.max(fixed, srcH)
  return {
    srcX,
    srcY,
    srcW,
    srcH,
    cellW,
    cellH,
    dstOffsetX: Math.floor((cellW - srcW) / 2),
    dstOffsetY: Math.floor((cellH - srcH) / 2),
  }
}

function buildSheetCanvasAndAtlas(
  seq: CapturedSequence,
  layout: ExportLayout,
  imageName: string,
  fx: VfxItem,
  outFps: number,
) {
  const { srcX, srcY, srcW, srcH, cellW, cellH, dstOffsetX, dstOffsetY } = layout
  const n = seq.shots.length
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt((n * cellH) / cellW))))
  const rows = Math.ceil(n / cols)
  const canvas = document.createElement('canvas')
  canvas.width = cols * cellW
  canvas.height = rows * cellH
  const ctx = canvas.getContext('2d')!

  const scratch = document.createElement('canvas')
  scratch.width = seq.w
  scratch.height = seq.h
  const sCtx = scratch.getContext('2d')!

  seq.shots.forEach((img, i) => {
    sCtx.putImageData(img, 0, 0)
    const dx = (i % cols) * cellW + dstOffsetX
    const dy = Math.floor(i / cols) * cellH + dstOffsetY
    ctx.drawImage(scratch, srcX, srcY, srcW, srcH, dx, dy, srcW, srcH)
  })

  const durationMs = Math.round(1000 / outFps)
  const framesObj: Record<
    string,
    { frame: { x: number; y: number; w: number; h: number }; duration: number }
  > = {}
  for (let i = 0; i < n; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    framesObj[`${fx.id.replace('/', '_')}_${String(i).padStart(3, '0')}`] = {
      frame: { x: col * cellW, y: row * cellH, w: cellW, h: cellH },
      duration: durationMs,
    }
  }

  const pivotX = seq.ox - srcX + dstOffsetX
  const pivotY = seq.oy - srcY + dstOffsetY
  const godotOffsetX = cellW / 2 - pivotX
  const godotOffsetY = cellH / 2 - pivotY

  const atlas = {
    frames: framesObj,
    meta: {
      app: 'DoGame Toolkit (pixelfx)',
      image: imageName,
      format: 'RGBA8888',
      size: { w: canvas.width, h: canvas.height },
      scale: '1',
      pixelfx: {
        id: fx.id,
        fps: outFps,
        loop: fx.meta.loop,
        columns: cols,
        rows,
        frameSize: [cellW, cellH],
        pivot: [pivotX, pivotY],
        godotCenteredOffset: [godotOffsetX, godotOffsetY],
        actorAlpha: seq.actorAlphas.some((a) => a < 1) ? seq.actorAlphas : undefined,
      },
    },
  }

  return {
    canvas,
    atlasJson: JSON.stringify(atlas, null, 2),
    cols,
    rows,
    frameW: cellW,
    frameH: cellH,
    frameCount: n,
    pivotX,
    pivotY,
    godotOffsetX,
    godotOffsetY,
    duration: seq.duration,
  }
}

export interface VfxSpriteSheetPreview {
  dataUrl: string
  sheetW: number
  sheetH: number
  cols: number
  rows: number
  frameW: number
  frameH: number
  frameCount: number
  pivotX: number
  pivotY: number
  godotOffsetX: number
  godotOffsetY: number
}

export function renderVfxSpriteSheetPreview(params: VfxExportParams): VfxSpriteSheetPreview {
  const safeName = params.fx.id.replace('/', '_')
  const seq = captureSequence(params, 'combined')
  const layout = resolveExportLayout(seq.shots, seq.w, seq.h, params.sizeMode)
  const built = buildSheetCanvasAndAtlas(
    seq,
    layout,
    `${safeName}_sheet.png`,
    params.fx,
    params.outFps,
  )
  return {
    dataUrl: built.canvas.toDataURL('image/png'),
    sheetW: built.canvas.width,
    sheetH: built.canvas.height,
    cols: built.cols,
    rows: built.rows,
    frameW: built.frameW,
    frameH: built.frameH,
    frameCount: built.frameCount,
    pivotX: built.pivotX,
    pivotY: built.pivotY,
    godotOffsetX: built.godotOffsetX,
    godotOffsetY: built.godotOffsetY,
  }
}

export async function exportVfxSpriteSheet(params: VfxExportParams) {
  const safeName = params.fx.id.replace('/', '_')
  const seq = captureSequence(params, 'combined')
  const layout = resolveExportLayout(seq.shots, seq.w, seq.h, params.sizeMode)
  const built = buildSheetCanvasAndAtlas(
    seq,
    layout,
    `${safeName}_sheet.png`,
    params.fx,
    params.outFps,
  )
  const pngBlob = await canvasToPngBlob(built.canvas)
  return { ...built, pngBlob, safeName }
}

export async function exportVfxGodotLayersZip(params: VfxExportParams): Promise<Blob> {
  const safeName = params.fx.id.replace('/', '_')
  const backSeq = captureSequence(params, 'back')
  const frontSeq = captureSequence(params, 'front')
  const previewSeq = captureSequence(params, 'combined')

  const combinedShots = [...backSeq.shots, ...frontSeq.shots]
  const sharedLayout = resolveExportLayout(combinedShots, backSeq.w, backSeq.h, params.sizeMode)

  const backBuilt = buildSheetCanvasAndAtlas(
    backSeq,
    sharedLayout,
    `${safeName}_back.png`,
    params.fx,
    params.outFps,
  )
  const frontBuilt = buildSheetCanvasAndAtlas(
    frontSeq,
    sharedLayout,
    `${safeName}_front.png`,
    params.fx,
    params.outFps,
  )
  const previewBuilt = buildSheetCanvasAndAtlas(
    previewSeq,
    sharedLayout,
    `${safeName}_preview.png`,
    params.fx,
    params.outFps,
  )

  const zip = new JSZip()
  zip.file(`${safeName}_back.png`, await canvasToPngBlob(backBuilt.canvas))
  zip.file(`${safeName}_back.json`, backBuilt.atlasJson)
  zip.file(`${safeName}_front.png`, await canvasToPngBlob(frontBuilt.canvas))
  zip.file(`${safeName}_front.json`, frontBuilt.atlasJson)
  zip.file(`${safeName}_preview.png`, await canvasToPngBlob(previewBuilt.canvas))
  return zip.generateAsync({ type: 'blob' })
}

export async function exportVfxFramesZip(params: VfxExportParams): Promise<Blob> {
  const safeName = params.fx.id.replace('/', '_')
  const seq = captureSequence(params, 'combined')
  const layout = resolveExportLayout(seq.shots, seq.w, seq.h, params.sizeMode)
  const { srcX, srcY, srcW, srcH, cellW, cellH, dstOffsetX, dstOffsetY } = layout

  const zip = new JSZip()
  const scratch = document.createElement('canvas')
  scratch.width = seq.w
  scratch.height = seq.h
  const sCtx = scratch.getContext('2d')!

  const cv = document.createElement('canvas')
  cv.width = cellW
  cv.height = cellH
  const ctx = cv.getContext('2d')!
  const digits = Math.max(3, String(seq.shots.length).length)

  for (let i = 0; i < seq.shots.length; i++) {
    sCtx.putImageData(seq.shots[i], 0, 0)
    ctx.clearRect(0, 0, cellW, cellH)
    ctx.drawImage(scratch, srcX, srcY, srcW, srcH, dstOffsetX, dstOffsetY, srcW, srcH)
    const blob = await canvasToPngBlob(cv)
    zip.file(`${safeName}_${String(i + 1).padStart(digits, '0')}.png`, blob)
  }

  const built = buildSheetCanvasAndAtlas(
    seq,
    layout,
    `${safeName}_sheet.png`,
    params.fx,
    params.outFps,
  )
  zip.file(`${safeName}_atlas.json`, built.atlasJson)
  return zip.generateAsync({ type: 'blob' })
}

export async function exportVfxGif(params: VfxExportParams): Promise<Blob> {
  const seq = captureSequence(params, 'combined')
  const layout = resolveExportLayout(seq.shots, seq.w, seq.h, params.sizeMode)
  const { srcX, srcY, srcW, srcH, cellW, cellH, dstOffsetX, dstOffsetY } = layout
  const delayMs = Math.round(1000 / params.outFps)

  const scratch = document.createElement('canvas')
  scratch.width = seq.w
  scratch.height = seq.h
  const sCtx = scratch.getContext('2d')!

  const frames: SpriteFrame[] = seq.shots.map((img, i) => {
    sCtx.putImageData(img, 0, 0)
    const canvas = document.createElement('canvas')
    canvas.width = cellW
    canvas.height = cellH
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(scratch, srcX, srcY, srcW, srcH, dstOffsetX, dstOffsetY, srcW, srcH)
    return {
      id: `vfx-${i}`,
      canvas,
      previewUrl: '',
      width: cellW,
      height: cellH,
      delayMs,
      enabled: true,
      label: `F${i + 1}`,
    }
  })

  return encodeFramesToGif(frames, { fps: params.outFps, transparent: true, quality: 10 })
}

const NON_LAYER_BOOL_OPTS = new Set([
  'topdown',
  'spawn',
  'dissipate',
  'hold',
  'darken',
  'uniform_crystals',
  'hot',
])

export type VfxLayerKind = 'combined' | 'depth' | 'core' | 'component' | 'particles'

export interface VfxLayerItem {
  id: string
  kind: VfxLayerKind
  labelZh: string
  labelEn: string
  badge: string
  shots: ImageData[]
}

export interface VfxLayerBreakdown {
  w: number
  h: number
  ox: number
  oy: number
  duration: number
  actorAlphas: number[]
  frameCount: number
  layout: ReturnType<typeof resolveExportLayout>
  layers: VfxLayerItem[]
}

function hasNonEmptyPixels(shots: ImageData[]): boolean {
  for (const img of shots) {
    const d = img.data
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] > 0) return true
    }
  }
  return false
}

function diffSequencePixels(withLayer: ImageData[], baseCore: ImageData[]): ImageData[] {
  const len = Math.min(withLayer.length, baseCore.length)
  const out: ImageData[] = []
  for (let fi = 0; fi < len; fi++) {
    const a = withLayer[fi]
    const b = baseCore[fi]
    const dst = new Uint8ClampedArray(a.data.length)
    const ad = a.data
    const bd = b.data
    for (let i = 0; i < ad.length; i += 4) {
      if (
        ad[i] !== bd[i] ||
        ad[i + 1] !== bd[i + 1] ||
        ad[i + 2] !== bd[i + 2] ||
        ad[i + 3] !== bd[i + 3]
      ) {
        dst[i] = ad[i]
        dst[i + 1] = ad[i + 1]
        dst[i + 2] = ad[i + 2]
        dst[i + 3] = ad[i + 3]
      }
    }
    out.push(new ImageData(dst, a.width, a.height))
  }
  return out
}

const drawBackCache = new WeakMap<PixelFxModule, boolean>()

function fxHasDrawBack(fx: VfxItem): boolean {
  const cached = drawBackCache.get(fx.mod)
  if (cached !== undefined) return cached
  let supported = false
  try {
    if (typeof fx.mod.create === 'function') {
      const inst = (
        fx.mod.create as (opts: Record<string, unknown>) => { drawBack?: unknown }
      )({})
      supported = typeof inst?.drawBack === 'function'
    }
  } catch {
    supported = false
  }
  drawBackCache.set(fx.mod, supported)
  return supported
}

function buildCoreOpts(
  fx: VfxItem,
  seededOpts: Record<string, unknown>,
): {
  activeBoolKeys: string[]
  activePartKeys: string[]
  prevParts: Record<string, Record<string, unknown>>
  coreOpts: Record<string, unknown>
} {
  const mOpts = fx.meta.options ?? {}
  const activeBoolKeys: string[] = []
  for (const [k, def] of Object.entries(mOpts)) {
    if (typeof def !== 'boolean' || NON_LAYER_BOOL_OPTS.has(k)) continue
    if (seededOpts[k] ?? def) {
      activeBoolKeys.push(k)
    }
  }

  const prevParts = (seededOpts.parts as Record<string, Record<string, unknown>> | undefined) ?? {}
  const activePartKeys = fx.partGroupKeys.filter((g) => prevParts[g]?.on !== false)

  const coreOpts: Record<string, unknown> = { ...seededOpts }
  for (const k of activeBoolKeys) coreOpts[k] = false
  if (activePartKeys.length > 0) {
    const offParts: Record<string, Record<string, unknown>> = { ...prevParts }
    for (const g of activePartKeys) {
      offParts[g] = { ...(offParts[g] ?? {}), on: false }
    }
    coreOpts.parts = offParts
  }

  return { activeBoolKeys, activePartKeys, prevParts, coreOpts }
}

const MAX_LAYER_PREVIEW_FRAMES = 16

export function buildVfxLayerBreakdown(params: VfxExportParams): VfxLayerBreakdown {
  // Lock seed so core vs component diffs match pixel-for-pixel
  const seededOpts: Record<string, unknown> = {
    seed: 1,
    ...params.opts,
  }

  // Cap preview FPS to at most ~16 evenly-spaced frames so long effects (e.g. 118f) render 8-15x faster
  const estDuration = Math.max(0.25, effectDuration(params.fx.meta, params.fx.mod, seededOpts))
  const previewFps = Math.max(
    2,
    Math.min(params.outFps, Math.floor(MAX_LAYER_PREVIEW_FRAMES / estDuration)),
  )
  const previewParams: VfxExportParams = { ...params, opts: seededOpts, outFps: previewFps }

  const combinedSeq = captureSequence(previewParams, 'combined')
  const layout = resolveExportLayout(
    combinedSeq.shots,
    combinedSeq.w,
    combinedSeq.h,
    params.sizeMode,
  )

  const layers: VfxLayerItem[] = [
    {
      id: 'combined',
      kind: 'combined',
      labelZh: '完整效果',
      labelEn: 'Combined',
      badge: 'ALL',
      shots: combinedSeq.shots,
    },
  ]

  // 1. Only capture Back/Front when the effect actually implements drawBack
  if (fxHasDrawBack(params.fx)) {
    const backSeq = captureSequence(previewParams, 'back')
    if (hasNonEmptyPixels(backSeq.shots)) {
      const frontSeq = captureSequence(previewParams, 'front')
      layers.push({
        id: 'back',
        kind: 'depth',
        labelZh: '后景层（角色后）',
        labelEn: 'Back Layer',
        badge: 'BACK',
        shots: backSeq.shots,
      })
      layers.push({
        id: 'front',
        kind: 'depth',
        labelZh: '前景层（角色前）',
        labelEn: 'Front Layer',
        badge: 'FRONT',
        shots: frontSeq.shots,
      })
    }
  }

  // 2. Collect active visual boolean component toggles & active particle groups
  const { activeBoolKeys, activePartKeys, prevParts, coreOpts } = buildCoreOpts(
    params.fx,
    seededOpts,
  )

  if (activeBoolKeys.length > 0 || activePartKeys.length > 0) {
    const coreSeq = captureSequence({ ...previewParams, opts: coreOpts }, 'combined')
    if (hasNonEmptyPixels(coreSeq.shots)) {
      layers.push({
        id: 'core',
        kind: 'core',
        labelZh: '核心主体',
        labelEn: 'Core Body',
        badge: 'CORE',
        shots: coreSeq.shots,
      })
    }

    // Extract each active boolean component via deterministic pixel diff
    for (const k of activeBoolKeys) {
      const withComp = captureSequence(
        { ...previewParams, opts: { ...coreOpts, [k]: true } },
        'combined',
      )
      const diffShots = diffSequencePixels(withComp.shots, coreSeq.shots)
      if (hasNonEmptyPixels(diffShots)) {
        layers.push({
          id: `opt_${k}`,
          kind: 'component',
          labelZh: VFX_OPTION_HINTS_ZH[k]?.split(/[（(：:，,]/)[0] ?? k,
          labelEn: k,
          badge: k,
          shots: diffShots,
        })
      }
    }

    // Extract each active particle group via deterministic pixel diff
    for (const g of activePartKeys) {
      const onePart: Record<string, Record<string, unknown>> = {
        ...((coreOpts.parts as Record<string, Record<string, unknown>>) ?? {}),
        [g]: { ...(prevParts[g] ?? {}), on: true },
      }
      const withPart = captureSequence(
        { ...previewParams, opts: { ...coreOpts, parts: onePart } },
        'combined',
      )
      const diffShots = diffSequencePixels(withPart.shots, coreSeq.shots)
      if (hasNonEmptyPixels(diffShots)) {
        layers.push({
          id: `part_${g}`,
          kind: 'particles',
          labelZh: `粒子 · ${VFX_PART_GROUP_ZH[g] ?? g}`,
          labelEn: `Particles · ${g}`,
          badge: g,
          shots: diffShots,
        })
      }
    }
  }

  return {
    w: combinedSeq.w,
    h: combinedSeq.h,
    ox: combinedSeq.ox,
    oy: combinedSeq.oy,
    duration: combinedSeq.duration,
    actorAlphas: combinedSeq.actorAlphas,
    frameCount: combinedSeq.shots.length,
    layout,
    layers,
  }
}

/** Exports a single isolated layer at full export FPS with exact alignment to the combined sheet */
export async function exportVfxLayerSpriteSheet(
  params: VfxExportParams,
  layer: VfxLayerItem,
) {
  const seededOpts: Record<string, unknown> = { seed: 1, ...params.opts }
  const fullParams: VfxExportParams = { ...params, opts: seededOpts }

  const combinedSeq = captureSequence(fullParams, 'combined')
  const sharedLayout = resolveExportLayout(
    combinedSeq.shots,
    combinedSeq.w,
    combinedSeq.h,
    params.sizeMode,
  )

  let layerShots = combinedSeq.shots
  if (layer.id === 'back') {
    layerShots = captureSequence(fullParams, 'back').shots
  } else if (layer.id === 'front') {
    layerShots = captureSequence(fullParams, 'front').shots
  } else if (layer.id !== 'combined') {
    const { prevParts, coreOpts } = buildCoreOpts(params.fx, seededOpts)
    const coreSeq = captureSequence({ ...fullParams, opts: coreOpts }, 'combined')
    if (layer.id === 'core') {
      layerShots = coreSeq.shots
    } else if (layer.id.startsWith('opt_')) {
      const k = layer.id.slice(4)
      const withComp = captureSequence(
        { ...fullParams, opts: { ...coreOpts, [k]: true } },
        'combined',
      )
      layerShots = diffSequencePixels(withComp.shots, coreSeq.shots)
    } else if (layer.id.startsWith('part_')) {
      const g = layer.id.slice(5)
      const onePart: Record<string, Record<string, unknown>> = {
        ...((coreOpts.parts as Record<string, Record<string, unknown>>) ?? {}),
        [g]: { ...(prevParts[g] ?? {}), on: true },
      }
      const withPart = captureSequence(
        { ...fullParams, opts: { ...coreOpts, parts: onePart } },
        'combined',
      )
      layerShots = diffSequencePixels(withPart.shots, coreSeq.shots)
    }
  }

  const safeName = `${params.fx.id.replace('/', '_')}_${layer.id}`
  const built = buildSheetCanvasAndAtlas(
    {
      ...combinedSeq,
      shots: layerShots,
    },
    sharedLayout,
    `${safeName}_sheet.png`,
    params.fx,
    params.outFps,
  )
  const pngBlob = await canvasToPngBlob(built.canvas)
  return { ...built, pngBlob, safeName }
}
