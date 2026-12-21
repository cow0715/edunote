import {
  bubbleRadius, choices, formatMarks, markerSize, markers, sheetSize,
  type OmrLayout, type Point,
} from './course-omr'

const position = ({ x, y }: Point) => `left:${x}mm;top:${y}mm`

export function courseOmrPrintHtml(layout: OmrLayout) {
  const dots = layout.rows.map(row =>
    `<b class="point number" style="${position({ x: row.labelX, y: row.y })}">${row.number}</b>` +
    row.bubbles.map(point => `<span class="point bubble" style="${position(point)}"></span>`).join('')
  ).join('')
  const columnLabels = layout.rows.filter(row => row.y === layout.rows[0].y).flatMap(row =>
    row.bubbles.map((point, i) => `<b class="point number" style="${position({ x: point.x, y: point.y - 8 })}">${choices[i]}</b>`)
  ).join('')
  const corners = markers.map(point => `<span class="point marker" style="${position(point)}"></span>`).join('')
  const code = formatMarks.map((point, i) => layout.code[i]
    ? `<span class="point code" style="${position(point)}"></span>`
    : '').join('')

  return `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${layout.title}</title>
    <style>
      @page { size: A4; margin: 0; }
      * { box-sizing: border-box; }
      body { margin: 0; background: white; color: black; font-family: "Pretendard", "Malgun Gothic", sans-serif; }
      .sheet { position: relative; width: ${sheetSize.width}mm; height: ${sheetSize.height - 1}mm; overflow: hidden; }
      .point { position: absolute; transform: translate(-50%, -50%); }
      .marker, .code { background: #000; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .marker { width: ${markerSize}mm; height: ${markerSize}mm; }
      .code { width: 4mm; height: 4mm; }
      header { position: absolute; top: 28mm; left: 31mm; right: 31mm; }
      h1 { font-size: 22pt; margin: 0 0 3mm; }
      p { margin: 0; font-size: 10pt; }
      .version { position: absolute; right: 0; top: 1mm; font-weight: bold; font-size: 9pt; }
      .bubble { width: ${bubbleRadius * 2}mm; height: ${bubbleRadius * 2}mm; border: .26mm solid black;
        border-radius: 100%; display: grid; place-items: center; color: #999; font-size: 6pt; }
      .number { font-size: 10pt; font-variant-numeric: tabular-nums; }
      footer { position: absolute; left: 31mm; right: 31mm; top: 251mm; border-top: .2mm solid black; padding-top: 4mm; }
    </style>
    <main class="sheet">
      ${corners}${code}
      <header><h1>${layout.title}</h1><p>이름 ____________________　　${layout.range}</p><span class="version">${layout.id}</span></header>
      ${columnLabels}${dots}
      <footer><p>각 문항의 답 하나를 진하게 채워 주세요. 네 모서리의 검은 사각형이 모두 보이게 답안지를 찍어 주세요.</p></footer>
    </main></html>`
}

export function printCourseOmr(layout: OmrLayout) {
  const printWindow = window.open('', '_blank')
  if (!printWindow) return false
  printWindow.opener = null
  printWindow.document.open()
  printWindow.document.write(courseOmrPrintHtml(layout))
  printWindow.document.close()
  printWindow.focus()
  printWindow.print()
  return true
}

