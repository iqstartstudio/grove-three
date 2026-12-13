// Adapted from Code Frames, copyright (c) 2026 Code Frames.
// MIT licence in LICENSE-Code-Frames.txt. Upstream revision 7e59cef.
import { h01, vnoise3, type V3 } from './math.ts'
import type { Species } from './species.ts'

export type Profile = 'balanced' | 'source'
export function createEnvelope(SP: Readonly<Species>, SEED: number, profile: Profile) {
  const source = profile === 'source'
  const RX = SP.rx,
    RYT = SP.ryT,
    RYB = SP.ryB,
    RZ = SP.rz ?? Math.min(240, SP.rx * 0.74)
  const C: V3 = [SP.cx ?? 333 + (SP.lean ?? 0), SP.cy, 0]
  // variants (SEED > 0) get their own crown proportions: narrow and tall, broad and low, ...
  const WF = SEED ? 0.8 + 0.38 * h01(SEED, 1.1) : 1,
    HF = SEED ? 0.85 + 0.3 * h01(2.2, SEED) : 1
  const lobe = (a: number) =>
    1 +
    (SP.rag ?? 1) *
      (0.08 * Math.sin(a * 3 + 1.2 + SEED * 1.7) +
        0.06 * Math.sin(a * 5 + 0.4 + SEED * 2.3) +
        0.05 * Math.sin(a * 7 + 2.1 + SEED * 0.9))
  // conifer tiers: where a point sits inside its tier (0 top of the tier .. 1 bottom); tiers droop toward the rim
  function tierFrac(p: V3) {
    if (!SP.tiers) return 0
    const th = (RYT + RYB) / SP.tiers,
      ph =
        (p[1] - (C[1] - RYT) - (0.5 * th * Math.abs(p[0] - C[0])) / RX) / th +
        0.45 * (vnoise3(p[0] / 38 + SEED, p[1] / 70) - 0.5) +
        0.12 * Math.sin(p[0] * 0.02 + p[1] * 0.004) // ragged, uneven tiers
    return ph - Math.floor(ph)
  }
  // distance in "envelope units" (1 = on the crown surface)
  function envD(p: V3) {
    const dy = (p[1] - C[1]) / (p[1] < C[1] ? RYT * HF : RYB) // the lower crown hangs down over the limbs
    if (SP.shape === 'cone') {
      // pointed top, widest low down, the bottom tier cut off flat-ish
      const u = Math.min(1, Math.max(0, (dy + 1) / 2)),
        wf = 0.05 + 0.95 * Math.pow(u, 0.9)
      const dx = (p[0] - C[0]) / (RX * WF * wf),
        dz = p[2] / (RZ * wf)
      return Math.hypot(dx, dz, dy > 0 ? dy ** 3 : 0) / lobe(Math.atan2(dy, dx)) + (dy < -1 ? 1 : 0)
    }
    const dx =
        (p[0] - C[0]) /
        (RX *
          WF *
          (source ? (p[0] > C[0] ? 0.93 : 1.03) : 1) *
          (1 - (SP.taper ?? 0.28) * Math.max(0, -dy) ** 2)),
      dz = p[2] / RZ
    return Math.hypot(dx, dy, dz) / lobe(Math.atan2(dy, dx))
  }

  return { C, RX, RYT, RYB, RZ, envD, tierFrac }
}
