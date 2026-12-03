import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

import { EditorThemeProvider, useEditorTheme } from '../../../../Theme/EditorThemeProvider'
import { useSheetsTheme } from './useSheetsTheme'

function renderSheetsTheme() {
  const setSheetsThemeChoice = vi.fn(async () => {})
  const clientInvoker = { setSheetsThemeChoice } as unknown as EditorRequiresClientMethods
  const wrapper = ({ children }: { children: ReactNode }) => (
    <EditorThemeProvider initialTheme="light">{children}</EditorThemeProvider>
  )
  const { result } = renderHook(() => ({ sheets: useSheetsTheme(clientInvoker), editorTheme: useEditorTheme() }), {
    wrapper,
  })
  return { result, setSheetsThemeChoice }
}

describe('useSheetsTheme', () => {
  it('passes the theme the client sends, System included', () => {
    const { result } = renderSheetsTheme()

    act(() => result.current.editorTheme.setTheme('system'))

    expect(result.current.sheets.theme).toBe('system')
  })

  it('sends a pick in the File menu to the client', () => {
    const { result, setSheetsThemeChoice } = renderSheetsTheme()

    act(() => result.current.sheets.setThemeSetting('dark'))

    expect(setSheetsThemeChoice).toHaveBeenCalledWith('dark')
  })
})
