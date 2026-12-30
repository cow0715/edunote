import { Check } from 'lucide-react'
import type { ComponentProps } from 'react'

type Treatment = 'filter' | 'primary' | 'row' | 'icon' | 'choice' | 'disclosure' | 'text' | 'surface'

/** Preserve native submit, ref, focus and formAction behaviour in composite controls. */
export function ActionControl({ treatment, ...props }: ComponentProps<'button'> & { treatment?: Treatment }) {
  const kind = treatment ?? (props['aria-pressed'] != null ? 'choice'
    : props['aria-expanded'] != null ? 'disclosure' : 'text')
  return <button data-action-style={kind} {...props} />
}

/** Multi-select filters show selection by shape as well as color. */
export function FilterChoice({selected,children,...props}:Omit<ComponentProps<'button'>,'aria-pressed'|'type'> & {selected:boolean}) {
  return <ActionControl {...props} type="button" treatment="filter" aria-pressed={selected}>
    {selected&&<Check size={16} aria-hidden/>}{children}
  </ActionControl>
}

export function ChoiceInput(props: ComponentProps<'input'> & {type:'checkbox'|'radio'|'range'}) {
  return <input data-slot="choice-input" {...props} />
}

/** No wrapper: preserve sticky column offsets and the caller's scroll container. */
export function DataTable(props: ComponentProps<'table'>) {
  return <table data-slot="data-table" {...props} />
}

export function NativePanel(props: ComponentProps<'dialog'>) {
  return <dialog data-slot="native-panel" {...props} />
}

export function AlertMessage({ as: Tag = 'p', tone = 'error', ...props }: ComponentProps<'p'> & { as?: 'p'|'span'|'div'; tone?: 'error'|'info' }) {
  return <Tag role={tone === 'error' ? 'alert' : 'status'} data-tone={tone} data-slot="alert-message" {...props} />
}
