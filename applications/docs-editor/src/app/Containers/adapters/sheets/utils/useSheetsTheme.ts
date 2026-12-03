import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { useCallback } from 'react'

import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'

import { useEditorTheme } from '../../../../Theme/EditorThemeProvider'

export function useSheetsTheme(clientInvoker: EditorRequiresClientMethods) {
  const { theme } = useEditorTheme()
  const setThemeSetting = useCallback(
    (choice: ThemeChoice) => {
      void clientInvoker.setSheetsThemeChoice(choice)
    },
    [clientInvoker],
  )
  return { theme, setThemeSetting }
}
