import { render, screen } from '@testing-library/react'

import EventManagerContext from '@proton/components/containers/eventManager/context'
import type { EventLoop } from '@proton/redux-shared-store-types/eventLoop'
import type { EventManager } from '@proton/shared/lib/eventManager/eventManager'

import { useDocsSession } from './docsSession'
import { BootstrappedDocsSessionProvider } from './BootstrappedDocsSessionProvider'

// The bootstrap's contexts the public apps mount, without the event manager they lack
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }))
vi.mock('@proton/components/hooks/useAuthentication', () => ({
  default: () => ({ UID: 'uid', getLocalID: () => 1 }),
}))
vi.mock('@proton/account/user/hooks', () => ({ useGetUser: () => vi.fn(), useUser: () => [] }))
vi.mock('@proton/account/userSettings/hooks', () => ({ useGetUserSettings: () => vi.fn(), useUserSettings: () => [] }))
vi.mock('@proton/account/addresses/hooks', () => ({ useGetAddresses: () => vi.fn(), useAddresses: () => [] }))
vi.mock('@proton/account/addressKeys/hooks', () => ({ useGetAddressKeys: () => vi.fn() }))

let subscribe: ReturnType<typeof useDocsSession>['subscribeToCoreEvents'] | undefined
function App() {
  const session = useDocsSession()
  subscribe = session.subscribeToCoreEvents
  return <div>{session.uid}</div>
}

describe('BootstrappedDocsSessionProvider', () => {
  beforeEach(() => {
    subscribe = undefined
  })

  test('renders without an event manager, as the public apps have none, and a subscription does nothing', () => {
    render(
      <BootstrappedDocsSessionProvider>
        <App />
      </BootstrappedDocsSessionProvider>,
    )

    expect(screen.getByText('uid')).toBeInTheDocument()
    const listener = vi.fn()
    const unsubscribe = subscribe!(listener)

    expect(() => unsubscribe()).not.toThrow()
    expect(listener).not.toHaveBeenCalled()
  })

  test("subscribes to the event manager's events", () => {
    const unsubscribe = vi.fn()
    const eventManager = { subscribe: vi.fn(() => unsubscribe) } as unknown as EventManager<EventLoop>
    const listener = vi.fn()
    render(
      <EventManagerContext.Provider value={eventManager}>
        <BootstrappedDocsSessionProvider>
          <App />
        </BootstrappedDocsSessionProvider>
      </EventManagerContext.Provider>,
    )

    expect(subscribe!(listener)).toBe(unsubscribe)
    expect(eventManager.subscribe).toHaveBeenCalledWith(listener)
  })
})
