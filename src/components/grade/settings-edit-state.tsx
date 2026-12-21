'use client'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'

export type SettingsEditState = { dirty: boolean; busy: boolean }
export const SettingsEditContext = createContext<((panel: string, state: SettingsEditState) => void) | null>(null)

/** A single navigation guard covers even the editors in inactive tabs. */
export function useSettingsPanels() {
  const [panelStates, setPanelStates] = useState<Record<string, SettingsEditState>>({})
  const reportPanel = useCallback((panel: string, state: SettingsEditState) => {
    setPanelStates(previous => {
      const last = previous[panel]
      if (!state.dirty && !state.busy) {
        if (!last) return previous
        const next = { ...previous }
        delete next[panel]
        return next
      }
      if (last?.dirty === state.dirty && last.busy === state.busy) return previous
      return { ...previous, [panel]: state }
    })
  }, [])
  const panels = Object.values(panelStates)
  return { panelStates, reportPanel, dirty: panels.some(p => p.dirty), busy: panels.some(p => p.busy) }
}

/** Optional registration keeps these panels usable outside the week settings dialog. */
export function useSettingsEditState(panel: string | null, dirty: boolean, busy = false) {
  const report = useContext(SettingsEditContext)
  useEffect(() => { if (panel) report?.(panel, { dirty, busy }) }, [report, panel, dirty, busy])
  useEffect(() => () => { if (panel) report?.(panel, { dirty: false, busy: false }) }, [report, panel])
}
