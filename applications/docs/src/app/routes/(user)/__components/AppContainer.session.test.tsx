import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CompatRouter } from 'react-router-dom-v5-compat'

import { ConfigContext } from '@proton/app-context/configContext'
import type { NotificationsManager } from '@proton/app-context/notifications/manager'
import { NotificationsContext } from '@proton/app-context/notifications/notificationsContext'

import config from '~/config'
import { createTestDocsSession, withDocsSession } from '~/session/testing'

import { AppContainer } from './AppContainer'

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }))
vi.mock('@unleash/proxy-client-react', async () => ({
  ...(await vi.importActual('@unleash/proxy-client-react')),
  useFlagsStatus: () => ({ flagsReady: true, flagsError: null }),
  useUnleashClient: () => ({}),
}))
// The app sets the Drive SDK up itself, with Drive's own hook
const mockInitDrive = vi.fn()
vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: () => undefined,
  useDrive: () => ({ init: mockInitDrive }),
}))
// Read from the bootstrap's contexts as on main, until the next MR: the docs-core hooks of the shell's Application and
// the Docs notifications settings
vi.mock('@proton/docs-core/Crypto/useGetCacheConfig', () => ({ useGetCacheConfig: () => vi.fn() }))
vi.mock('@proton/docs-core/Crypto/useGetVerificationKey', () => ({ useGetVerificationKey: () => vi.fn() }))
vi.mock('@proton/docs-core/Crypto/useCreateDocumentNode', () => ({ useCreateDocumentNode: () => vi.fn() }))
vi.mock('@proton/components/hooks/docs/useDocsNotificationsSettings', () => ({
  useDocsNotificationsSettings: () => ({}),
}))
vi.mock('@proton/docs-shared/Tracer/Module', () => ({ default: { trace: vi.fn() } }))
// docs-core's Application is the app's own, not the session's: a stand-in keeps the test on the session
vi.mock('@proton/docs-core/Application/Application', () => ({
  Application: class {
    logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  },
}))
vi.mock('../(homepage)/recents/page', () => ({ default: () => <div>homepage</div> }))
vi.mock('../(document)/doc/page', () => ({ default: () => <div>v0</div> }))
vi.mock('../(document)/doc2/page', () => ({ default: () => <div>v1</div> }))

describe('AppContainer', () => {
  test('runs on a DocsSession alone, without the bootstrap', async () => {
    const unsubscribe = vi.fn()
    const subscribeToCoreEvents = vi.fn(() => unsubscribe)
    const session = createTestDocsSession({ subscribeToCoreEvents })
    const notifications = { createNotification: vi.fn() } as unknown as NotificationsManager

    // Only what any bootstrap mounts: ProtonApp's config and notifications, and the router. No Redux store,
    // ApiProvider, AuthenticationProvider or EventManagerProvider.
    const { unmount } = render(
      <ConfigContext.Provider value={config}>
        <NotificationsContext.Provider value={notifications}>
          <MemoryRouter initialEntries={['/recents']}>
            <CompatRouter>
              <AppContainer />
            </CompatRouter>
          </MemoryRouter>
        </NotificationsContext.Provider>
      </ConfigContext.Provider>,
      { wrapper: withDocsSession(session) },
    )

    expect(await screen.findByText('homepage')).toBeInTheDocument()
    expect(mockInitDrive).toHaveBeenCalledWith(expect.objectContaining({ appName: 'proton-docs' }))
    expect(subscribeToCoreEvents).toHaveBeenCalledTimes(1)

    unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
