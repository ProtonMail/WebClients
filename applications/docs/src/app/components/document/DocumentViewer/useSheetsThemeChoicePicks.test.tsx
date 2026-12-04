import { act, renderHook } from '@testing-library/react'

import { useApi } from '@proton/app-context/useApi'
import { ApplicationEvent } from '@proton/docs-core/Application/ApplicationEvent'
import { InternalEventBus } from '@proton/docs-shared/Events/InternalEventBus'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { readThemeChoice, writeThemeChoice } from '~/utils/editorTheme'

import { useSheetsThemeChoicePicks } from './useSheetsThemeChoicePicks'

vi.mock('@proton/shared/lib/helpers/metrics')
vi.mock('@proton/app-context/useApi', () => ({ useApi: vi.fn() }))

beforeEach(() => {
  vi.mocked(useApi).mockReturnValue(vi.fn() as unknown as Api)
  vi.mocked(sendTelemetryReport).mockClear()
})

afterEach(() => {
  window.localStorage.clear()
})

function setup(enabled: boolean) {
  const eventBus = new InternalEventBus()
  renderHook(() => useSheetsThemeChoicePicks({ eventBus, enabled }))
  return (choice: string) =>
    act(() => eventBus.publish({ type: ApplicationEvent.SheetsThemeChoicePicked, payload: choice }))
}

function pickWith(enabled: boolean, choice: string) {
  setup(enabled)(choice)
}

describe('useSheetsThemeChoicePicks', () => {
  it('remembers a pick in the File menu as the Sheets choice, not the Docs one', () => {
    pickWith(true, 'dark')

    expect(readThemeChoice('sheets')).toBe('dark')
    expect(readThemeChoice('docs')).toBe('light')
  })

  it('reports a pick of another option as theme.changed for Sheets, and not the option already chosen', () => {
    writeThemeChoice('sheets', 'light')
    const pick = setup(true)

    pick('light')
    expect(sendTelemetryReport).not.toHaveBeenCalled()

    pick('dark')
    expect(sendTelemetryReport).toHaveBeenCalledTimes(1)
    expect(sendTelemetryReport).toHaveBeenCalledWith(
      expect.objectContaining({
        event: TelemetryDocsEditorEvents.theme_changed,
        dimensions: { product: 'sheets', setting: 'dark', theme: 'dark' },
      }),
    )
  })

  it('ignores picks while off, as on a document or with the dark theme off', () => {
    pickWith(false, 'dark')

    expect(readThemeChoice('sheets')).toBe('light')
    expect(sendTelemetryReport).not.toHaveBeenCalled()
  })
})
