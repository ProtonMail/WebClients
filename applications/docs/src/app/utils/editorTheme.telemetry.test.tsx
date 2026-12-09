import { act, renderHook } from '@testing-library/react'
import { useFlagsStatus } from '@unleash/proxy-client-react'

import { TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import { ColorScheme } from '@proton/theme/constants'
import { useTheme } from '@proton/theme/ThemeProvider'

import { useDocsSession } from '~/session/docsSession'
import { readThemeChoice, useReportEditorThemeInUse, useThemeChoice, writeThemeChoice } from './editorTheme'

vi.mock('@proton/shared/lib/helpers/metrics')
const api = vi.fn() as unknown as Api
vi.mock('~/session/docsSession', () => ({ useDocsSession: vi.fn() }))
vi.mock('@unleash/proxy-client-react', () => ({ useFlagsStatus: vi.fn(), useFlag: vi.fn() }))
vi.mock('@proton/theme/ThemeProvider', () => ({ useTheme: vi.fn() }))

function given({
  flagsReady = true,
  flagsError = null as unknown,
  computerDark = false,
}: { flagsReady?: boolean; flagsError?: unknown; computerDark?: boolean } = {}) {
  vi.mocked(useDocsSession).mockReturnValue({ api } as ReturnType<typeof useDocsSession>)
  vi.mocked(useFlagsStatus).mockReturnValue({ flagsReady, flagsError })
  vi.mocked(useTheme).mockReturnValue({
    information: { colorScheme: computerDark ? ColorScheme.Dark : ColorScheme.Light },
  } as ReturnType<typeof useTheme>)
}

beforeEach(() => vi.mocked(sendTelemetryReport).mockClear())

describe('useReportEditorThemeInUse', () => {
  type Props = Parameters<typeof useReportEditorThemeInUse>[0]
  const opened: Props = { documentKey: 'doc-1', shown: true, product: 'docs', editorTheme: 'dark' }
  const useOpenedPage = (props: Props) => useReportEditorThemeInUse(props)

  afterEach(() => window.localStorage.clear())

  it("reports theme.in_use with the editor's Theme choice and the theme shown, once the document shows", () => {
    given({ computerDark: true })
    writeThemeChoice('docs', 'system')
    const system: Props = { ...opened, editorTheme: 'system' }
    const { rerender } = renderHook(useOpenedPage, { initialProps: { ...system, shown: false } })
    expect(sendTelemetryReport).not.toHaveBeenCalled()

    rerender(system)
    rerender(system)

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsEditor,
      event: TelemetryDocsEditorEvents.theme_in_use,
      dimensions: { product: 'docs', setting: 'system', theme: 'dark' },
      delay: false,
    })
  })

  it("reports a sheet with Sheets' Theme choice", () => {
    given()
    writeThemeChoice('sheets', 'dark')

    renderHook(useOpenedPage, {
      initialProps: { documentKey: 'sheet-1', shown: true, product: 'sheets', editorTheme: 'dark' },
    })

    expect(vi.mocked(sendTelemetryReport).mock.calls[0][0].dimensions).toEqual({
      product: 'sheets',
      setting: 'dark',
      theme: 'dark',
    })
  })

  it('reports light while DocsDarkTheme is off, whatever the choice', () => {
    given()
    writeThemeChoice('docs', 'dark')

    renderHook(useOpenedPage, { initialProps: { ...opened, editorTheme: 'light' } })

    expect(vi.mocked(sendTelemetryReport).mock.calls[0][0].dimensions).toEqual({
      product: 'docs',
      setting: 'dark',
      theme: 'light',
    })
  })

  it('reports again for another document, not for a theme change in the same one', () => {
    given()
    const { rerender } = renderHook(useOpenedPage, { initialProps: opened })

    rerender({ ...opened, editorTheme: 'light' })
    rerender({ ...opened, documentKey: 'doc-2', editorTheme: 'light' })

    expect(vi.mocked(sendTelemetryReport).mock.calls.map(([report]) => report.dimensions)).toEqual([
      { product: 'docs', setting: 'light', theme: 'dark' },
      { product: 'docs', setting: 'light', theme: 'light' },
    ])
  })

  it('waits for the flags, then reports', () => {
    given({ flagsReady: false })
    const { rerender } = renderHook(useOpenedPage, { initialProps: { ...opened, editorTheme: 'light' } })
    expect(sendTelemetryReport).not.toHaveBeenCalled()

    given({ flagsReady: true })
    rerender(opened)

    expect(sendTelemetryReport).toHaveBeenCalledOnce()
    expect(vi.mocked(sendTelemetryReport).mock.calls[0][0].dimensions).toEqual({
      product: 'docs',
      setting: 'light',
      theme: 'dark',
    })
  })

  it('reports with the flags failed to load, as in dev', () => {
    given({ flagsReady: false, flagsError: new Error('no proxy') })

    renderHook(useOpenedPage, { initialProps: opened })

    expect(sendTelemetryReport).toHaveBeenCalledOnce()
  })
})

describe('useReportEditorThemeInUse, once a day per browser and product', () => {
  type Props = Parameters<typeof useReportEditorThemeInUse>[0]
  const docs: Props = { documentKey: 'doc-1', shown: true, product: 'docs', editorTheme: 'light' }
  /** A document opened in a new page load: a new hook, with what the browser remembers */
  const open = (props: Props) => renderHook(() => useReportEditorThemeInUse(props)).unmount()
  const sentDimensions = () => vi.mocked(sendTelemetryReport).mock.calls.map(([report]) => report.dimensions)

  beforeEach(() => {
    given()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 4, 9, 0))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('sends on the first load of the day, not on a second one the same day', () => {
    open(docs)
    vi.setSystemTime(new Date(2026, 11, 4, 23, 59))
    open({ ...docs, documentKey: 'doc-2' })

    expect(sentDimensions()).toEqual([{ product: 'docs', setting: 'light', theme: 'light' }])
  })

  it('sends again the next day', () => {
    open(docs)
    vi.setSystemTime(new Date(2026, 11, 5, 0, 1))
    open(docs)

    expect(sendTelemetryReport).toHaveBeenCalledTimes(2)
  })

  it('sends again the same day once the setting changed', () => {
    open(docs)
    writeThemeChoice('docs', 'system')
    open({ ...docs, editorTheme: 'system' })

    expect(sentDimensions()).toEqual([
      { product: 'docs', setting: 'light', theme: 'light' },
      { product: 'docs', setting: 'system', theme: 'light' },
    ])
  })

  it('sends again the same day once the theme shown changed', () => {
    writeThemeChoice('docs', 'system')
    open({ ...docs, editorTheme: 'system' })
    given({ computerDark: true })
    open({ ...docs, editorTheme: 'system' })

    expect(sentDimensions()).toEqual([
      { product: 'docs', setting: 'system', theme: 'light' },
      { product: 'docs', setting: 'system', theme: 'dark' },
    ])
  })

  it('counts Docs and Sheets separately', () => {
    open(docs)
    open({ ...docs, documentKey: 'sheet-1', product: 'sheets' })
    open({ ...docs, documentKey: 'sheet-2', product: 'sheets' })

    expect(sentDimensions()).toEqual([
      { product: 'docs', setting: 'light', theme: 'light' },
      { product: 'sheets', setting: 'light', theme: 'light' },
    ])
  })

  it('without localStorage, sends once per page load at most', async () => {
    const disabled = () => {
      throw new Error('storage disabled')
    }
    vi.stubGlobal('localStorage', { getItem: disabled, setItem: disabled, removeItem: disabled })
    vi.resetModules()
    const pageLoad = await import('./editorTheme')
    const openInPage = (props: Props) => renderHook(() => pageLoad.useReportEditorThemeInUse(props)).unmount()

    openInPage(docs)
    openInPage({ ...docs, documentKey: 'doc-2', editorTheme: 'dark' })
    openInPage({ ...docs, documentKey: 'sheet-1', product: 'sheets' })

    expect(sentDimensions()).toEqual([
      { product: 'docs', setting: 'light', theme: 'light' },
      { product: 'sheets', setting: 'light', theme: 'light' },
    ])
  })
})

describe('useThemeChoice picks', () => {
  afterEach(() => window.localStorage.clear())

  it.each([
    ['dark', false, 'dark'],
    ['system', true, 'dark'],
    ['system', false, 'light'],
  ] as const)(
    'picking %s with the computer dark %s reports theme.changed showing %s',
    (choice, computerDark, theme) => {
      given({ computerDark })
      const { result } = renderHook(() => useThemeChoice('sheets'))

      act(() => result.current[1](choice))

      expect(result.current[0]).toBe(choice)
      expect(readThemeChoice('sheets')).toBe(choice)
      expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
        api,
        measurementGroup: TelemetryMeasurementGroups.docsEditor,
        event: TelemetryDocsEditorEvents.theme_changed,
        dimensions: { product: 'sheets', setting: choice, theme },
        delay: false,
      })
    },
  )

  it('reports nothing when the picked option is already the choice', () => {
    given()
    const { result } = renderHook(() => useThemeChoice('docs'))

    act(() => result.current[1]('light'))

    expect(sendTelemetryReport).not.toHaveBeenCalled()
  })
})
