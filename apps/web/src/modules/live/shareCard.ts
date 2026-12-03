/**
 * Share cards (E4-03, ANI-81): the picture a chat app or social network shows for a live link.
 * Drawn on a canvas with the app's own font, 1200 × 630 (the Open Graph size), and uploaded as
 * a PNG; the server puts it in the page head of /live/{id}.
 */

export const CARD_WIDTH = 1200
export const CARD_HEIGHT = 630

export interface CardSpec {
  event: string
  /** Venue and season, for instance. */
  subtitle: string
  category?: { code: string; name: string }
  /** The official top three, when published. */
  podium?: { rank: number; name: string }[]
  /** Labels in the reader's language. */
  labels: { live: string; podium: string; follow: string }
  /** Where the page lives, such as judge26.example.org. */
  host: string
}

const INK = '#0a0d13'
const BLUE = '#2a51cf'
const YELLOW = '#f5d240'
const MUTED = '#9aa3b5'
const FONT = '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif'

type Measure = Pick<CanvasRenderingContext2D, 'measureText'>

/** Breaks `text` into at most `max` lines of `width`; the last one ends in "…" if cut. */
export function wrapLines(ctx: Measure, text: string, width: number, max: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= width || !line) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length <= max) return lines
  const kept = lines.slice(0, max)
  let last = `${kept[max - 1]} ${lines.slice(max).join(' ')}`
  while (last.length > 1 && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1)
  kept[max - 1] = `${last.trimEnd()}…`
  return kept
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

/** The app mark (public/icon.svg) at x, y, size s. */
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const k = s / 512
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  ctx.fillStyle = BLUE
  roundRect(ctx, 0, 0, 512, 512, 112)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 60
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D('M292 140V296a76 76 0 0 1-152 0'))
  ctx.fillStyle = YELLOW
  ctx.beginPath()
  ctx.arc(378, 164, 34, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Draws the card. Exported for the default image and tests in a real browser. */
export function drawCard(ctx: CanvasRenderingContext2D, spec: CardSpec) {
  const pad = 80
  const width = CARD_WIDTH - pad * 2
  ctx.fillStyle = INK
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
  // A Field Blue glow from the corner: depth without a photo.
  const glow = ctx.createRadialGradient(CARD_WIDTH, 0, 0, CARD_WIDTH, 0, 900)
  glow.addColorStop(0, 'rgba(42, 81, 207, 0.55)')
  glow.addColorStop(1, 'rgba(42, 81, 207, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
  ctx.textBaseline = 'alphabetic'

  // Header: the mark, and "Live results" in Scoreboard Yellow.
  mark(ctx, pad, pad - 8, 64)
  ctx.font = `600 26px ${FONT}`
  ctx.fillStyle = YELLOW
  ctx.fillText(spec.labels.live.toUpperCase(), pad + 92, pad + 34)
  // Where it lives, on the right of the header.
  ctx.font = `500 26px ${FONT}`
  ctx.fillStyle = MUTED
  ctx.textAlign = 'right'
  ctx.fillText(spec.host, CARD_WIDTH - pad, pad + 34)
  ctx.textAlign = 'left'

  let y = pad + 150
  if (spec.category) {
    ctx.font = `800 40px ${FONT}`
    const code = spec.category.code
    const w = ctx.measureText(code).width + 40
    ctx.fillStyle = YELLOW
    roundRect(ctx, pad, y - 46, w, 62, 14)
    ctx.fillStyle = INK
    ctx.fillText(code, pad + 20, y)
    ctx.font = `600 36px ${FONT}`
    ctx.fillStyle = '#fff'
    ctx.fillText(
      wrapLines(ctx, spec.category.name, width - w - 24, 1)[0] ?? '',
      pad + w + 24,
      y - 2,
    )
    y += 70
    ctx.font = `500 30px ${FONT}`
    ctx.fillStyle = MUTED
    ctx.fillText(wrapLines(ctx, spec.event, width, 1)[0] ?? '', pad, y)
    y += 70
    const podium = spec.podium ?? []
    if (podium.length) {
      ctx.font = `600 22px ${FONT}`
      ctx.fillStyle = MUTED
      ctx.fillText(spec.labels.podium.toUpperCase(), pad, y)
      y += 54
      for (const p of podium.slice(0, 3)) {
        ctx.font = `800 44px ${FONT}`
        ctx.fillStyle = p.rank === 1 ? YELLOW : '#fff'
        ctx.fillText(String(p.rank), pad, y)
        ctx.font = `700 44px ${FONT}`
        ctx.fillStyle = '#fff'
        ctx.fillText(wrapLines(ctx, p.name, width - 70, 1)[0] ?? '', pad + 70, y)
        y += 60
      }
    } else {
      ctx.font = `700 64px ${FONT}`
      ctx.fillStyle = '#fff'
      for (const line of wrapLines(ctx, spec.labels.follow, width, 2)) {
        ctx.fillText(line, pad, y + 20)
        y += 76
      }
    }
  } else {
    ctx.font = `800 84px ${FONT}`
    ctx.fillStyle = '#fff'
    for (const line of wrapLines(ctx, spec.event, width, 2)) {
      ctx.fillText(line, pad, y + 10)
      y += 96
    }
    ctx.font = `500 34px ${FONT}`
    ctx.fillStyle = MUTED
    ctx.fillText(wrapLines(ctx, spec.subtitle, width, 1)[0] ?? '', pad, y + 20)
  }

  ctx.fillStyle = YELLOW
  ctx.fillRect(0, CARD_HEIGHT - 10, CARD_WIDTH, 10)
}

/** Renders the card to a PNG, once the app's font is ready. */
export async function renderCard(spec: CardSpec): Promise<Blob> {
  await Promise.all(
    ['500', '600', '700', '800'].map((w) => document.fonts?.load(`${w} 40px "Inter Variable"`)),
  ).catch(() => {})
  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas_unavailable')
  drawCard(ctx, spec)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas_empty'))), 'image/png'),
  )
}
