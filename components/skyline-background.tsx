'use client'

import { useEffect, useRef } from 'react'

const VIEW_W = 1600
const VIEW_H = 700

type Rect = { kind: 'rect'; x: number; y: number; w: number; h: number }
type Poly = { kind: 'poly'; points: string }
type Shape = Rect | Poly
type Light = { x: number; y: number }

type LayerConfig = {
  seed: number
  minH: number
  maxH: number
  minW: number
  maxW: number
  maxGap: number
  lightDensity: number
  depth: number
  fillClass: string
  delay: number
}

// Deterministic PRNG so server and client render identical geometry.
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a += 0x6d2b79f5
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function r(n: number) {
  return Math.round(n * 10) / 10
}

function generateLayer(cfg: LayerConfig) {
  const rand = mulberry32(cfg.seed)
  const shapes: Shape[] = []
  const lights: Light[] = []
  let x = -60

  while (x < VIEW_W + 60) {
    const w = cfg.minW + rand() * (cfg.maxW - cfg.minW)
    let h = cfg.minH + rand() * (cfg.maxH - cfg.minH)
    if (rand() < 0.12) h *= 1.3
    const top = VIEW_H - h

    shapes.push({ kind: 'rect', x: r(x), y: r(top), w: r(w), h: r(h) })

    let cx = x
    let cw = w
    let ctop = top
    const tiers = Math.floor(rand() * 3)
    for (let i = 0; i < tiers; i++) {
      const inset = cw * (0.1 + rand() * 0.12)
      const th = h * (0.05 + rand() * 0.07)
      cx += inset
      cw -= inset * 2
      ctop -= th
      shapes.push({ kind: 'rect', x: r(cx), y: r(ctop), w: r(cw), h: r(th + 1) })
    }

    const crown = rand()
    if (crown < 0.16 && cw > 18) {
      shapes.push({
        kind: 'poly',
        points: `${r(cx)},${r(ctop + 0.5)} ${r(cx + cw / 2)},${r(ctop - cw * 0.85)} ${r(cx + cw)},${r(ctop + 0.5)}`,
      })
    } else if (crown < 0.34) {
      const sh = h * (0.12 + rand() * 0.1)
      shapes.push({ kind: 'rect', x: r(cx + cw / 2 - 1.5), y: r(ctop - sh), w: 3, h: r(sh + 1) })
    } else if (crown < 0.48) {
      const ah = 14 + rand() * 26
      shapes.push({ kind: 'rect', x: r(cx + cw * 0.72), y: r(ctop - ah), w: 1.5, h: r(ah + 1) })
    } else if (crown < 0.64 && h < cfg.maxH * 0.75) {
      const tx = cx + cw * (0.15 + rand() * 0.45)
      shapes.push({ kind: 'rect', x: r(tx + 1), y: r(ctop - 6), w: 1.2, h: 6 })
      shapes.push({ kind: 'rect', x: r(tx + 9), y: r(ctop - 6), w: 1.2, h: 6 })
      shapes.push({ kind: 'rect', x: r(tx), y: r(ctop - 17), w: 11, h: 11 })
      shapes.push({
        kind: 'poly',
        points: `${r(tx - 1)},${r(ctop - 16.5)} ${r(tx + 5.5)},${r(ctop - 23)} ${r(tx + 12)},${r(ctop - 16.5)}`,
      })
    }

    if (cfg.lightDensity > 0) {
      for (let wy = top + 14; wy < VIEW_H - 12; wy += 10) {
        for (let wx = x + 6; wx < x + w - 6; wx += 7) {
          if (rand() < cfg.lightDensity) lights.push({ x: r(wx), y: r(wy) })
        }
      }
    }

    x += w + (rand() * cfg.maxGap - 4)
  }

  return { shapes, lights }
}

const LAYERS: LayerConfig[] = [
  {
    seed: 11,
    minH: 220,
    maxH: 470,
    minW: 34,
    maxW: 96,
    maxGap: 10,
    lightDensity: 0,
    depth: 10,
    fillClass: 'fill-skyline-far',
    delay: 0,
  },
  {
    seed: 42,
    minH: 140,
    maxH: 360,
    minW: 44,
    maxW: 120,
    maxGap: 14,
    lightDensity: 0.05,
    depth: 26,
    fillClass: 'fill-skyline-mid',
    delay: 150,
  },
  {
    seed: 97,
    minH: 60,
    maxH: 210,
    minW: 60,
    maxW: 150,
    maxGap: 18,
    lightDensity: 0.03,
    depth: 52,
    fillClass: 'fill-skyline-near',
    delay: 300,
  },
]

const GEOMETRY = LAYERS.map(generateLayer)

export function Skyline() {
  const layerRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let targetX = 0
    let targetY = 0
    let currentX = 0
    let currentY = 0
    let frame = 0

    const onMove = (e: PointerEvent) => {
      targetX = (e.clientX / window.innerWidth) * 2 - 1
      targetY = (e.clientY / window.innerHeight) * 2 - 1
    }

    const tick = () => {
      currentX += (targetX - currentX) * 0.035
      currentY += (targetY - currentY) * 0.035
      layerRefs.current.forEach((el, i) => {
        if (!el) return
        const d = LAYERS[i].depth
        el.style.transform = `translate3d(${(-currentX * d).toFixed(2)}px, ${(-currentY * d * 0.3).toFixed(2)}px, 0)`
      })
      frame = requestAnimationFrame(tick)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    frame = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-linear-to-b from-sky-top from-30% to-sky-horizon" />

      {GEOMETRY.map((layer, i) => (
        <div
          key={LAYERS[i].seed}
          className="animate-skyline-rise absolute inset-y-0 -inset-x-16"
          style={{ animationDelay: `${LAYERS[i].delay}ms` }}
        >
          <div
            ref={(el) => {
              layerRefs.current[i] = el
            }}
            className="absolute inset-0 will-change-transform"
          >
            <svg
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              preserveAspectRatio="xMidYMax slice"
              className="absolute inset-0 size-full"
            >
              <g className={LAYERS[i].fillClass}>
                {layer.shapes.map((s, j) =>
                  s.kind === 'rect' ? (
                    <rect key={j} x={s.x} y={s.y} width={s.w} height={s.h} />
                  ) : (
                    <polygon key={j} points={s.points} />
                  ),
                )}
              </g>
              {i === LAYERS.length - 1 && (
                <g className="fill-none stroke-foreground/5" strokeWidth={1}>
                  {layer.shapes.map((s, j) =>
                    s.kind === 'rect' ? (
                      <rect key={j} x={s.x} y={s.y} width={s.w} height={s.h} />
                    ) : (
                      <polygon key={j} points={s.points} />
                    ),
                  )}
                </g>
              )}
              <g className="fill-foreground" opacity={i === 1 ? 0.28 : 0.4}>
                {layer.lights.map((l, j) => (
                  <rect key={j} x={l.x} y={l.y} width={2.5} height={4} />
                ))}
              </g>
            </svg>
          </div>
        </div>
      ))}

      <div className="absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-background to-transparent" />
    </div>
  )
}
