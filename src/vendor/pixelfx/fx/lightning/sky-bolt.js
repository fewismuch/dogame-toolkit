// The bolt's forked shape, its halo-body-core inking and its flicker follow Sprite Fusion's open-source
// lightning (https://www.spritefusion.com/pixel-art-vfx/lightning), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, clamp, rng, WHITE, hex, sparkle } from "../../core/index.js";
import { VOLT, PLASMA, zigzag, stroke, flight, spark, trace } from "./_lib.js";

export const meta = {
  name: "Sky bolt",
  desc: "A forked bolt tears down from overhead, flickers on impact, lights the strike and throws plasma sparks from the floor.",
  tags: ["lightning", "electric", "strike", "weather", "ground", "one-shot"],
  size: [168, 176],
  origin: [84, 164],
  duration: 1.3,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: VOLT,
    sparks: PLASMA,
    seed: 8,
    height: 100,
    // false: skip the wide violet halo and column glow (cleaner on transparent exports)
    darken: true,
    // 0.25..2.5: stroke spacing and channel cool (1 = default)
    bolt_life: 1,
    // 0.25..2.5: flicker rate along the bolt and floor spark hang time
    spark_life: 1,
  },
};

const FLICK = [1, 0.72, 0.3, 0.95, 0.5, 0.8, 0.22];
const level = (a) => (a < 0 ? 0 : FLICK[Math.floor(a * 30 + 1e-4)] ?? 0);

function timing(o = {}) {
  const SKL = clamp(o.spark_life ?? 1, 0.25, 2.5);
  const BL = clamp(o.bolt_life ?? 1, 0.25, 2.5);
  const at = (d) => d * BL;
  const STROKES = [
    { t: 0, k: 1 },
    { t: at(0.28), k: 0.8 },
    { t: at(0.5), k: 0.55 },
  ];
  const last = STROKES.at(-1);
  const D = Math.ceil((Math.max(last.t + 0.75 * BL, 0.6 * SKL) + 0.1) * 30 - 1e-6) / 30;
  return { SKL, BL, STROKES, last, D };
}

export function recordDuration(o) {
  return timing(o).D;
}

function now(t, STROKES, SKL) {
  for (let i = STROKES.length - 1; i >= 0; i--) {
    const s = STROKES[i];
    if (t >= s.t) return { i, s, a: t - s.t, k: level((t - s.t) / SKL) * s.k };
  }
  return null;
}

export function draw(p, t, o) {
  const { SKL, BL, STROKES, last } = timing(o);
  const C = fit(o.palette, 8), S = o.sparks.map(hex), H = clamp(o.height, 48, 156);
  const br = rng(o.seed, 5), bx1 = br.range(-8, 8), bx0 = bx1 + br.range(-5, 5), y0 = -H - 3, yGlow = -H;
  const atmo = o.darken !== false;
  const bolt = zigzag(rng(o.seed, 9), bx0, y0, bx1, 0, 0.22, 0.7);
  const trunk = bolt.paths[0].pts;
  const s = now(t, STROKES, SKL);
  const next = STROKES.find((q) => q.t > t);

  const impact = (k, hero) => {
    p.circle(bx1, -1, 3 * k + 1.5, atmo ? C[2] : C[4]);
    p.circle(bx1, -1, 3 * k + 0.5, C[5]);
    p.circle(bx1, -1, 2 * k, WHITE);
    p.glow(bx1, -3, 18, C[5], 0.45 * k);
    if (atmo) {
      p.glow(bx1, -0.22 * H, 0.78 * H, C[3], 0.5 * k);
      p.glow(bx0, yGlow, H * 0.84, C[4], 0.3 * k);
    }
    if (hero) p.glow(bx0, yGlow * 0.5, H * 0.5, C[3], 0.25);
  };

  if (next && next !== STROKES[0] && t > next.t - 0.06 * BL) {
    const u = (t - (next.t - 0.06 * BL)) / (0.06 * BL), i1 = Math.floor(u * trunk.length);
    trace(p, trunk, C[3], 1);
    trace(p, trunk, C[6], 1, Math.max(0, i1 - 18), i1);
    for (let i = Math.max(0, i1 - 18); i < Math.min(trunk.length, i1); i += 4) p.glow(trunk[i][0], trunk[i][1], 9, C[4], 0.35);
  } else if (s && s.k > 0) {
    const hero = s.i === 0 && s.a < 1 / 30;
    stroke(p, bolt, s.k, C, hero ? 1.15 : 1, {
      hero,
      noHalo: !atmo,
      light: atmo ? 0.5 * s.k : 0,
      core: s.k > 0.6 ? (hero ? 1.2 : 0.8) : 0,
    });
    impact(s.k, hero);
    if (hero) sparkle(p, bx1, -2, Math.round(10 * s.k), C[6], C[4], 0.3);
  } else if (s) {
    const cool = clamp((s.a - 0.23 * BL) / (0.45 * BL));
    const fade = s.i === STROKES.length - 1 ? 1 - clamp((t - last.t - 0.23 * BL) / (0.48 * BL)) : 1 - cool;
    if (fade > 0.02) {
      const k = fade * s.s.k;
      stroke(p, bolt, k, C, 1, { noHalo: !atmo, light: atmo ? 0.12 * k : 0 });
      p.circle(bx1, -1, 2 * k + 1, C[4]);
      p.glow(bx1, -3, 12 + 8 * k, C[4], 0.22 * k);
    }
  }

  for (let j = 0; j < 16; j++) {
    const q = rng(o.seed, 31, j), life = q.range(0.25, 0.6) * SKL;
    if (t >= life) continue;
    const a = -Math.PI / 2 + q.range(-1.3, 1.3), sp = q.range(60, 200), [x, y, vx, vy] = flight(bx1, -1, Math.cos(a) * sp, Math.sin(a) * sp, t, { floor: 0 });
    spark(p, x, y, vx, vy, 1 - t / life, S);
  }
}