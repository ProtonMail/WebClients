import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

import { type DocsSession, useDocsSession } from '~/session/docsSession'

type DocsNotificationsContextValue = ReturnType<DocsSession['useDocsNotificationsSettings']>

const DocsNotificationsContext = createContext<DocsNotificationsContextValue | null>(null)

export function DocsNotificationsProvider({ children }: { children: ReactNode }) {
  const { useDocsNotificationsSettings } = useDocsSession()
  const notificationSettings = useDocsNotificationsSettings()
  return <DocsNotificationsContext.Provider value={notificationSettings}>{children}</DocsNotificationsContext.Provider>
}

export function useDocsNotifications() {
  const context = useContext(DocsNotificationsContext)
  if (!context) {
    throw new Error('Missing DocsNotifications context')
  }
  return context
}
