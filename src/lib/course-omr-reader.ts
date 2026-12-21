import {
  bubbleRadius, classifyMarks, formatMarks, markers, omrLayouts,
  type OmrLayout, type Point, type Scan,
} from './course-omr'

type GrayImage = { pixels: Uint8Array; width: number; height: number }
type ScanResult = { ok: true; scan: Scan } | { ok: false; reason: 'markers' | 'layout' }
type Project = (point: Point) => Point

function markerCandidates({ pixels, width, height }: GrayImage) {
  const minSide = Math.min(width, height) * 0.014
  const maxSide = Math.min(width, height) * 0.10
  const seen = new Uint8Array(pixels.length)
  const queue = new Int32Array(pixels.length)
  const candidates: (Point & { area: number })[] = []

  for (let start = 0; start < pixels.length; start++) {
    if (seen[start] || pixels[start] > 95) continue
    let end = 0
    function add(index: number) {
      if (seen[index] || pixels[index] > 95) return
      seen[index] = 1
      queue[end++] = index
    }
    add(start)
    let x0 = width, y0 = height, x1 = 0, y1 = 0
    for (let head = 0; head < end; head++) {
      const index = queue[head]
      const x = index % width
      const y = Math.floor(index / width)
      x0 = Math.min(x0, x); x1 = Math.max(x1, x)
      y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      if (x > 0) add(index - 1)
      if (x + 1 < width) add(index + 1)
      if (y > 0) add(index - width)
      if (y + 1 < height) add(index + width)
    }
    const w = x1 - x0 + 1
    const h = y1 - y0 + 1
    if (w >= minSide && h >= minSide && w <= maxSide && h <= maxSide &&
        w / h >= 0.55 && w / h <= 1.8 && end / (w * h) >= 0.58) {
      candidates.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, area: end })
    }
  }
  return candidates.sort((a, b) => b.area - a.area).slice(0, 10)
}

// Homography from a unit rectangle to the four measured marker centres.
function projection([a, b, c, d]: Point[]): Project | null {
  const dx = b.x - c.x
  const dy = b.y - c.y
  const ex = d.x - c.x
  const ey = d.y - c.y
  const rx = a.x - b.x + c.x - d.x
  const ry = a.y - b.y + c.y - d.y
  const det = dx * ey - ex * dy
  if (Math.abs(det) < 1) return null
  const g = (rx * ey - ex * ry) / det
  const h = (dx * ry - rx * dy) / det
  if ([1 + g, 1 + h, 1 + g + h].some(n => n < 0.35 || n > 2.8)) return null
  return ({ x, y }) => {
    const u = (x - markers[0].x) / (markers[1].x - markers[0].x)
    const v = (y - markers[0].y) / (markers[3].y - markers[0].y)
    const k = 1 + g * u + h * v
    return {
      x: ((b.x * (1 + g) - a.x) * u + (d.x * (1 + h) - a.x) * v + a.x) / k,
      y: ((b.y * (1 + g) - a.y) * u + (d.y * (1 + h) - a.y) * v + a.y) / k,
    }
  }
}

function sample(image: GrayImage, at: Point) {
  const x = Math.round(at.x)
  const y = Math.round(at.y)
  return x >= 0 && x < image.width && y >= 0 && y < image.height ? image.pixels[y * image.width + x] : 255
}

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

function orderedCorners(points: Point[], areaFloor: number) {
  const centre = {
    x: points.reduce((total, p) => total + p.x, 0) / 4,
    y: points.reduce((total, p) => total + p.y, 0) / 4,
  }
  const corners = [...points].sort((a, b) =>
    Math.atan2(a.y - centre.y, a.x - centre.x) - Math.atan2(b.y - centre.y, b.x - centre.x))
  const edges = corners.map((p, i) => cross(p, corners[(i + 1) % 4], corners[(i + 2) % 4]))
  if (edges.some(area => area < areaFloor * 0.35)) return null
  return (edges[0] + edges[2]) / 2 >= areaFloor ? corners : null
}

function alignment(image: GrayImage, corners: Point[]) {
  for (let rotation = 0; rotation < 4; rotation++) {
    const project = projection(corners.map((_, i) => corners[(i + rotation) % 4]))
    if (!project) continue
    const black = Math.max(...markers.map(point => sample(image, project(point))))
    const paper = formatMarks.map(({ x, y }) => sample(image, project({ x, y: y - 4 })))
    const white = Math.min(...paper)
    if (white - black < 75) continue
    const bits = formatMarks.map(point => {
      const value = sample(image, project(point))
      if (value < black + (white - black) * 0.35) return 1
      if (value > black + (white - black) * 0.72) return 0
      return -1
    })
    const layout = omrLayouts.find(candidate => candidate.code.every((bit, i) => bit === bits[i]))
    if (layout) return { project, layout }
  }
  return null
}

function locate(image: GrayImage) {
  const candidates = markerCandidates(image)
  const areaFloor = image.width * image.height * 0.17
  for (let a = 0; a < candidates.length - 3; a++) {
    for (let b = a + 1; b < candidates.length - 2; b++) {
      for (let c = b + 1; c < candidates.length - 1; c++) {
        for (let d = c + 1; d < candidates.length; d++) {
          const corners = orderedCorners([candidates[a], candidates[b], candidates[c], candidates[d]], areaFloor)
          const result = corners && alignment(image, corners)
          if (result) return result
        }
      }
    }
  }
  return null
}

const bubbleSamples = Array.from({ length: 49 }, (_, i) => ({
  x: ((i % 7) - 3) * bubbleRadius / 4.4,
  y: (Math.floor(i / 7) - 3) * bubbleRadius / 4.4,
})).filter(({ x, y }) => Math.hypot(x, y) <= bubbleRadius * 0.7)

function inkFraction(image: GrayImage, project: Project, { x, y }: Point) {
  const paper = Math.max(
    sample(image, project({ x, y: y + 3.8 })),
    sample(image, project({ x, y: y - 3.8 })),
  )
  const threshold = Math.min(178, Math.max(45, paper - 45))
  const dark = bubbleSamples.filter(offset => sample(image, project({ x: x + offset.x, y: y + offset.y })) < threshold)
  return dark.length / bubbleSamples.length
}

export function readCourseOmr(image: GrayImage, expected: OmrLayout): ScanResult {
  const match = locate(image)
  if (!match) return { ok: false, reason: 'markers' }
  if (match.layout.id !== expected.id) return { ok: false, reason: 'layout' }
  return {
    ok: true,
    scan: expected.rows.map(row => ({
      number: row.number,
      mark: classifyMarks(row.bubbles.map(point => inkFraction(image, match.project, point))),
    })),
  }
}

export async function readCourseOmrPhoto(file: File, layout: OmrLayout) {
  if (file.size > 15 * 1024 * 1024) throw new Error('사진은 15MB 이하로 올려 주세요.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, 1500 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    if (Math.min(canvas.width, canvas.height) < 280) throw new Error('사진이 작아요. 답안지를 가까이에서 다시 찍어 주세요.')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('이 브라우저에서는 사진을 읽을 수 없어요.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const pixels = new Uint8Array(canvas.width * canvas.height)
    for (let i = 0; i < pixels.length; i++) {
      const p = i * 4
      pixels[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2])
    }
    return readCourseOmr({ pixels, width: canvas.width, height: canvas.height }, layout)
  } finally {
    URL.revokeObjectURL(url)
  }
}

