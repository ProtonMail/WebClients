import type { ReactNode } from 'react'

import { useDocsNotificationsSettings } from '@proton/components/hooks/docs/useDocsNotificationsSettings'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import type { UserModel } from '@proton/shared/lib/interfaces/User'
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings'

import { type DocsSession, DocsSessionProvider } from './docsSession'

/**
 * A `DocsSession` for tests, with no bootstrap behind it: calls resolve with empty data and hooks return it. Pass what
 * a test needs in `overrides`.
 */
export function createTestDocsSession(overrides: Partial<DocsSession> = {}): DocsSession {
  const user = { ID: 'user-id', Name: 'user', DisplayName: 'User', Email: 'user@proton.me' } as UserModel
  const userSettings = {} as UserSettings

  return {
    api: vi.fn().mockResolvedValue({}) as unknown as Api,
    uid: 'uid',
    localId: 0,
    getUser: vi.fn().mockResolvedValue(user),
    getUserSettings: vi.fn().mockResolvedValue(userSettings),
    getAddresses: vi.fn().mockResolvedValue([]),
    getAddressKeys: vi.fn().mockResolvedValue([]),
    useUser: () => user,
    useUserSettings: () => userSettings,
    useAddresses: () => [],
    useContactEmails: () => [],
    useIsAppOutdated: () => false,
    useHomepageStorage: () => undefined,
    useInitializeDrive: () => vi.fn(),
    useV0Dependencies: () => ({}),
    // The bootstrap's, which tests mock with `vi.mock('@proton/components/hooks/docs/useDocsNotificationsSettings')`
    useDocsNotificationsSettings,
    subscribeToCoreEvents: vi.fn(() => () => {}),
    ...overrides,
  }
}

/** A `wrapper` for `render` and `renderHook` that provides `session` */
export function withDocsSession(session: DocsSession = createTestDocsSession()) {
  return function DocsSessionWrapper({ children }: { children: ReactNode }) {
    return <DocsSessionProvider session={session}>{children}</DocsSessionProvider>
  }
}
