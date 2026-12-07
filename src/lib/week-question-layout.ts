import { buildSourceLines, type NativePiece } from './book-pdf/layout-source'
import { findWeekQuestionHeadings } from './week-question-inventory'

export function readWeekQuestionPage(pieces: NativePiece[], page: number, width: number) {
  const lines = buildSourceLines(pieces, page, width).sort((a, b) => b.y - a.y || a.x - b.x)
  const result = (layout: 'single' | 'double' | 'ambiguous', ordered = lines) => ({
    layout, lines: ordered.map(line => line.text),
  })
  // A second column has a recurring text start near the middle of the page.
  // Measure starts rather than the gap between line ends: PDF glyph advances
  // can extend past the visible text and right up to the next column.
  const body = lines.filter(line => line.width > width * 0.1 && /[\p{L}\p{N}]/u.test(line.text))
  const left = body.filter(line => line.x < width * 0.33)
  const middle = body.filter(line => line.x >= width * 0.37 && line.x <= width * 0.67)
  const tolerance = width * 0.02
  const right = middle.reduce<typeof middle>((best, candidate) => {
    const nearby = middle.filter(line => Math.abs(line.x - candidate.x) <= tolerance)
    return nearby.length > best.length ? nearby : best
  }, [])
  const rightHeading = lines.some(line => line.x >= width * 0.37 && line.x <= width * 0.67 &&
    findWeekQuestionHeadings([line.text]).length > 0)
  if (left.length < 3 || right.length < 3) {
    const neighboringRightLines = right.length === 2 && Math.abs(right[0].y - right[1].y) < width * 0.12
    return result(left.length && (rightHeading || neighboringRightLines) ? 'ambiguous' : 'single')
  }

  const top = Math.min(Math.max(...left.map(line => line.y)), Math.max(...right.map(line => line.y)))
  const bottom = Math.max(Math.min(...left.map(line => line.y)), Math.min(...right.map(line => line.y)))
  const inBody = (line: (typeof lines)[number]) => line.y >= bottom && line.y <= top
  const leftStart = Math.min(...left.map(line => line.x))
  const spansBody = (line: (typeof lines)[number]) => line.width > width * 0.64 &&
    (line.x <= leftStart + tolerance || line.text.replace(/\s/g, '').length >= 24)
  // Stacked blocks and a full-width block interrupting two columns need the
  // original page layout to decide the order.
  if (left.filter(inBody).length < 2 || right.filter(inBody).length < 2 ||
      left.some(line => inBody(line) && spansBody(line))) {
    return result('ambiguous')
  }

  const split = Math.min(...right.map(line => line.x)) - tolerance
  // Keep full-width material outside the overlapping columns in page order.
  const spansColumns = (line: (typeof lines)[number]) => line.x < split && line.width > width * 0.64
  const headers = lines.filter(line => line.y > top && spansColumns(line))
  const footers = lines.filter(line => line.y < bottom && spansColumns(line))
  const spanning = new Set([...headers, ...footers])
  const columns = lines.filter(line => !spanning.has(line))
  return result('double', [
    ...headers,
    ...columns.filter(line => line.x < split),
    ...columns.filter(line => line.x >= split),
    ...footers,
  ])
}
