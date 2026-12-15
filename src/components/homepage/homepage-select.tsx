'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { Select } from 'radix-ui'
import s from './homepage-select.module.css'

type Props = {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  name?: string
  required?: boolean
  disabled?: boolean
  plain?: boolean
  icon?: ReactNode
  align?: 'start' | 'end'
  describedBy?: string
}

// Radix reserves the empty string for clearing a selection. '공통 글만' and
// '미정' are selectable empty values, whereas a required academy is a placeholder.
const emptyChoice = '__homepage_empty__'

export function HomepageSelect({
  label, value, onChange, options, name, required, disabled, plain, icon, align = 'start', describedBy,
}: Props) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null)
  const selected = options.find(item => item.value === value)
  const items = required ? options.filter(item => item.value !== '') : options
  const placeholder = options.find(item => !item.value)?.label || '선택'

  return <Select.Root
    value={selected ? value || (required ? '' : emptyChoice) : ''}
    onValueChange={v => onChange(v === emptyChoice ? '' : v)}
    onOpenChange={open => {
      // A modal dialog makes everything outside its own top layer inert.
      if (open) setDialog(trigger.current?.closest('dialog') ?? null)
    }}
    name={name} disabled={disabled || items.length === 0} required={required}>
    <Select.Trigger ref={trigger} aria-label={label} aria-describedby={describedBy}
      className={s.trigger} data-plain={plain || undefined} data-hp-select="">
      {icon}
      <span className={s.value}><Select.Value placeholder={placeholder} /></span>
      <Select.Icon asChild><ChevronDown className={s.chevron} size={16} aria-hidden /></Select.Icon>
    </Select.Trigger>
    <Select.Portal container={dialog}>
      <Select.Content position="popper" sideOffset={5} collisionPadding={10} align={align}
        className={s.menu} aria-label={label} data-plain={plain || undefined}>
        <Select.ScrollUpButton className={s.scroll}><ChevronUp size={16} aria-hidden /></Select.ScrollUpButton>
        <Select.Viewport className={s.list}>
          {items.map(item => (
            <Select.Item key={item.value} className={s.item} value={item.value || emptyChoice}>
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator><Check size={17} strokeWidth={2.4} aria-hidden /></Select.ItemIndicator>
            </Select.Item>
          ))}
        </Select.Viewport>
        <Select.ScrollDownButton className={s.scroll}><ChevronDown size={16} aria-hidden /></Select.ScrollDownButton>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
}
