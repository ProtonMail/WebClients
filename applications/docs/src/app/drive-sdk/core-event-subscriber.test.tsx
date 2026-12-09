import { renderHook } from '@testing-library/react'

import { createTestDocsSession, withDocsSession } from '~/session/testing'
import { useCoreEventSubscription } from './core-event-subscriber'

vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: vi.fn(),
}))

const unsubscribe = vi.fn()
const subscribeToCoreEvents = vi.fn(() => unsubscribe)

const wrapper = withDocsSession(createTestDocsSession({ subscribeToCoreEvents }))

afterEach(() => {
  vi.clearAllMocks()
})

describe('useCoreEventSubscription', () => {
  test('subscribes and unsubscribes on unmount', () => {
    const { unmount } = renderHook(() => useCoreEventSubscription(), { wrapper })

    expect(subscribeToCoreEvents).toHaveBeenCalledTimes(1)
    expect(unsubscribe).not.toHaveBeenCalled()

    unmount()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
