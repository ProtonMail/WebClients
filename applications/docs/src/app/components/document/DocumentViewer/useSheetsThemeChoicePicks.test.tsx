import { act, renderHook } from '@testing-library/react'

import { ApplicationEvent } from '@proton/docs-core/Application/ApplicationEvent'
import { InternalEventBus } from '@proton/docs-shared/Events/InternalEventBus'

import { readThemeChoice } from '~/utils/editorTheme'

import { useSheetsThemeChoicePicks } from './useSheetsThemeChoicePicks'

afterEach(() => {
  window.localStorage.clear()
})

function pickWith(enabled: boolean, choice: string) {
  const eventBus = new InternalEventBus()
  renderHook(() => useSheetsThemeChoicePicks({ eventBus, enabled }))
  act(() => eventBus.publish({ type: ApplicationEvent.SheetsThemeChoicePicked, payload: choice }))
}

describe('useSheetsThemeChoicePicks', () => {
  it('remembers a pick in the File menu as the Sheets choice, not the Docs one', () => {
    pickWith(true, 'dark')

    expect(readThemeChoice('sheets')).toBe('dark')
    expect(readThemeChoice('docs')).toBe('light')
  })

  it('ignores picks while off, as on a document or with the dark theme off', () => {
    pickWith(false, 'dark')

    expect(readThemeChoice('sheets')).toBe('light')
  })
})
