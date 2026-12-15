import { fireEvent, screen, within } from '@testing-library/react'
import { vi } from 'vitest'

// jsdom has no layout engine. Radix scrolls the focused item into view.
HTMLElement.prototype.scrollIntoView ??= vi.fn()

export async function chooseHomepageOption(trigger: HTMLElement, name: string) {
  fireEvent.keyDown(trigger, {key:'Enter'})
  const list = await screen.findByRole('listbox')
  const option = within(list).getByRole('option', {name})
  fireEvent.keyDown(option, {key:'Enter'})
}
