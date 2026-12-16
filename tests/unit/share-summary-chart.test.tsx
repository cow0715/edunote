// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SummaryChart } from '@/app/share/[token]/summary-chart'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function chart(averages: (number | null)[]) {
  const onSelectWeek = vi.fn()
  const points = averages.map((classAvg, i) => ({
    weekId: 'week-' + i, date: '12/' + (i + 1), label: (i + 1) + '주차', rate: i % 2 ? 100 : 0, classAvg,
  }))
  render(<SummaryChart points={points} caption="시험 정답률 (%)" onSelectWeek={onSelectWeek}/>)
  return {onSelectWeek, graph: screen.getByRole('img', {name: '시험 정답률 (%)'})}
}

it('uses a single native button for the dot, value, date and keyboard activation of each week', () => {
  const {onSelectWeek} = chart([null, 75])
  const first = screen.getByRole('button', {name: '1주차, 12/1, 0%, 기록 보기'})
  const second = screen.getByRole('button', {name: '2주차, 12/2, 100%, 반 평균 75%, 기록 보기'})
  fireEvent.click(first.querySelector('circle')!)
  fireEvent.click(within(second).getByText('100'))
  fireEvent.click(within(first).getByText('12/1'))
  second.focus()
  expect(document.activeElement).toBe(second)
  expect(second.tagName).toBe('BUTTON')
  second.click()
  expect(onSelectWeek.mock.calls).toEqual([['week-0'], ['week-1'], ['week-0'], ['week-1']])
})

it.each([2, 5, 12, 20])('centers all %i line vertices on the same minimum-width columns as the labels', count => {
  const {graph} = chart(Array(count).fill(null))
  const track = graph.parentElement!
  const viewport = track.parentElement!
  expect(viewport.dir).toBe('rtl')
  expect(viewport.classList.contains('overflow-x-auto')).toBe(true)
  expect(track.dir).toBe('ltr')
  const buttons = screen.getAllByRole('button')
  expect(buttons).toHaveLength(count)
  const column = parseFloat(track.style.minWidth) / count
  expect(column).toBeGreaterThanOrEqual(44)
  const path = graph.querySelector('path[pathLength]')!.getAttribute('d')
  const height = Number(graph.getAttribute('height'))
  expect(graph.getAttribute('viewBox')).toBe(`0 0 ${column * count} ${height}`)
  expect(graph.getAttribute('preserveAspectRatio')).toBe('none')
  buttons.forEach((button, index) => {
    const point = button.querySelector('circle')!
    expect(point.getAttribute('cx')).toBe('50%')
    const y = Number(point.getAttribute('cy'))
    expect(Math.min(y, height - y)).toBeGreaterThanOrEqual(22)
    expect(path).toContain(`${index ? 'L' : 'M'}${(index + 0.5) * column} ${y}`)
  })
})

it('draws separate class-average segments across gaps, retaining zero and excluding isolated averages', () => {
  const {graph} = chart([0, 55, null, 70, 90, null, 82])
  const line = graph.querySelector('path[stroke-dasharray="4 4"]')!.getAttribute('d')!
  expect(line.match(/[ML]\d+/g)).toEqual(['M24', 'L72', 'M168', 'L216'])
})

it('draws no dashed average when there are no adjacent samples', () => {
  const {graph} = chart([60, null, 80])
  expect(graph.querySelector('path[stroke-dasharray="4 4"]')).toBeNull()
})

it('keeps the individual line on top at a crossing or equal class averages', () => {
  const {graph} = chart([0, 100, 20, 60])
  const line = graph.querySelector('path[pathLength]')!
  expect(line.hasAttribute('vector-effect')).toBe(false)
  expect(line).toBe(graph.lastElementChild)
  expect(screen.queryByRole('group', {name: '그래프 이동'})).toBeNull()
})

it('supports arrow keys and jumps to the earliest and latest weeks without opening records', () => {
  const {onSelectWeek} = chart(Array(24).fill(null))
  const buttons = screen.getAllByRole('button', {name: /기록 보기/})
  buttons[23].focus()
  for (const [key, i] of [['ArrowLeft', 22], ['Home', 0], ['ArrowRight', 1], ['End', 23]] as const) {
    fireEvent.keyDown(document.activeElement!, {key})
    expect(document.activeElement).toBe(buttons[i])
  }
  expect(onSelectWeek).not.toHaveBeenCalled()
})

it('uses the visible range for keyboard access and keeps navigation button-free at every width', () => {
  let resize!: () => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback }
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('matchMedia', () => ({matches: true}))
  const {graph, onSelectWeek} = chart(Array(24).fill(null))
  const viewport = graph.parentElement!.parentElement!
  const scrollTo = vi.fn()
  Object.defineProperties(viewport, {
    clientWidth: {value: 314, configurable: true},
    scrollWidth: {value: 314 * 4},
    scrollTo: {value: scrollTo},
  })
  act(resize)
  expect(graph.parentElement!.style.width).toBe('400%')
  expect(graph.getAttribute('viewBox')).toBe('0 0 1256 130')
  expect(graph.querySelector('path[pathLength]')!.getAttribute('d')).toContain('L' + (23.5 * (314 / 6)) + ' ')
  expect(viewport.querySelectorAll('button[tabindex="0"]')).toHaveLength(1)
  const buttons = within(viewport).getAllByRole('button')
  expect(screen.getAllByRole('button')).toHaveLength(24)
  expect(buttons[23].tabIndex).toBe(0)
  expect(graph.querySelector('path[pathLength]')!.getAttribute('stroke-dasharray')).toBeNull()
  expect(viewport.querySelector('[style*="animation-delay"]')).toBeNull()
  fireEvent.scroll(viewport, {target: {scrollLeft: -942}})
  expect(buttons[5].tabIndex).toBe(0)
  fireEvent.keyDown(buttons[5], {key: 'End'})
  expect(Math.abs(scrollTo.mock.lastCall![0].left)).toBe(0)
  expect(scrollTo.mock.lastCall![0].behavior).toBe('instant')
  expect(onSelectWeek).not.toHaveBeenCalled()
  Object.defineProperty(viewport, 'clientWidth', {value: 201, configurable: true})
  act(resize)
  expect(graph.parentElement!.style.width).toBe('600%')
  expect(screen.queryByRole('group', {name: '그래프 이동'})).toBeNull()
  Object.defineProperty(viewport, 'clientWidth', {value: 1200})
  act(resize)
  expect(graph.parentElement!.style.width).toBe('100%')
})

it('allows mouse dragging without opening records and leaves touch scrolling to the browser', () => {
  let resize!: () => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback }
    observe() {}
    disconnect() {}
  })
  const {graph, onSelectWeek} = chart(Array(24).fill(null))
  const viewport = graph.parentElement!.parentElement!
  const setPointerCapture = vi.fn()
  const scrollTo = vi.fn()
  Object.defineProperties(viewport, {
    clientWidth: {value: 300}, scrollWidth: {value: 1200},
    scrollTo: {value: scrollTo}, setPointerCapture: {value: setPointerCapture},
  })
  act(resize)
  const last = within(viewport).getAllByRole('button')[23]
  function gesture(pointerType: string, distance: number) {
    // jsdom versions without PointerEvent discard pointer fields from fireEvent.pointerMove.
    function pointer(type: string, clientX: number, buttons: number) {
      const event = new MouseEvent(type, {bubbles: true, clientX, button: 0, buttons})
      fireEvent(last, Object.assign(event, {pointerType, pointerId: 1}))
    }
    pointer('pointerdown', 60, 1)
    pointer('pointermove', 60 + distance, 1)
    pointer('pointerup', 60 + distance, 0)
  }
  gesture('touch', 100)
  expect(setPointerCapture).not.toHaveBeenCalled()
  gesture('mouse', 109)
  expect(setPointerCapture).toHaveBeenCalledWith(1)
  expect(viewport.scrollLeft).toBe(-109)
  expect(viewport.style.scrollSnapType).toBe('')
  expect(scrollTo.mock.lastCall![0].left).toBe(-100)
  fireEvent.click(last, {detail: 1})
  expect(onSelectWeek).not.toHaveBeenCalled()
  gesture('mouse', 2)
  fireEvent.click(last, {detail: 1})
  expect(onSelectWeek).toHaveBeenCalledWith('week-23')
})
