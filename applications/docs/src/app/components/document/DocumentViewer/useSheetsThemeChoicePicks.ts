import { useEffect } from 'react'

import { ApplicationEvent } from '@proton/docs-core/Application/ApplicationEvent'
import type { InternalEventBusInterface } from '@proton/docs-shared/Events/InternalEventBusInterface'
import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'

import { useThemeChoice } from '~/utils/editorTheme'

type Options = {
  eventBus: InternalEventBusInterface
  /** On a spreadsheet's page with the dark theme on: Sheets shows no Theme item otherwise. */
  enabled: boolean
}

/** Remembers a theme picked in Sheets' File menu as the Sheets choice, and reports it as `theme.changed`. */
export function useSheetsThemeChoicePicks({ eventBus, enabled }: Options) {
  const [, setChoice] = useThemeChoice('sheets')

  useEffect(() => {
    if (!enabled) {
      return
    }
    return eventBus.addEventCallback(
      (picked: ThemeChoice) => setChoice(picked),
      ApplicationEvent.SheetsThemeChoicePicked,
    )
  }, [eventBus, enabled, setChoice])
}
