import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

import type { RecoveryCondition, SessionStatus } from '@proton-docs/realtime-sdk'

import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'

import { createFakeSession } from './createFakeSession'
import {
  AUTO_RETRY_FIRST_WAIT_MS,
  AUTO_RETRY_MAX_WAIT_MS,
  isAutoRetried,
  useAutoRetry,
  wasRetriedByDoc2,
} from './useAutoRetry'

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
const application = { logger } as unknown as ApplicationProviderProps['application']
const wrapper = ({ children }: { children: ReactNode }) => (
  <ApplicationProvider application={application}>{children}</ApplicationProvider>
)

const HOUR = 60 * 60 * 1000
const idleEvicted = { name: 'stopped', condition: 'idleEvicted', retryable: true } as const
const transient = { name: 'stopped', condition: 'transient', retryable: true } as const

let onLine = true

function setVisibility(visibilityState: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibilityState })
  document.dispatchEvent(new Event('visibilitychange'))
}
function setOnline(online: boolean) {
  onLine = online
  window.dispatchEvent(new Event(online ? 'online' : 'offline'))
}
const pointerDown = () => window.dispatchEvent(new Event('pointerdown'))

function renderRetry() {
  const fake = createFakeSession({ status: { name: 'connected' } })
  // As the SDK, retry() leaves `stopped` at once
  fake.mocks.retry.mockImplementation(async () => fake.setSnapshot({ status: { name: 'connecting' } }))
  const rendered = renderHook(() => useAutoRetry(fake.session), { wrapper })
  /** A stop, as a new status object each time, as the SDK makes one per stop */
  const stop = (status: SessionStatus = transient) => act(() => fake.setSnapshot({ status: { ...status } }))
  return { fake, stop, ...rendered }
}

describe('isAutoRetried', () => {
  test.each<[RecoveryCondition, boolean, boolean]>([
    ['transient', true, true],
    ['overloaded', true, true],
    ['staleBaseCommit', true, true],
    ['divergedFromServer', true, true],
    ['closedNormally', true, true],
    ['idleEvicted', true, true],
    ['infrastructureDegraded', true, false],
    ['authExpired', false, false],
    ['permissionsChanged', false, false],
    ['clientRejected', false, false],
    ['clientOutdated', false, false],
    ['encryptionFailed', false, false],
    ['linkRevoked', false, false],
  ])('a %s stop, retryable: %s, is retried by doc2: %s', (condition, retryable, expected) => {
    expect(isAutoRetried({ name: 'stopped', condition, retryable })).toBe(expected)
  })

  test('only a stop is', () => {
    expect(isAutoRetried({ name: 'reconnecting', condition: 'transient', nextAttemptAt: 0, budgetExpiresAt: 0 })).toBe(
      false,
    )
  })
})

describe('useAutoRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    onLine = true
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => onLine)
    setVisibility('visible')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  test.each([idleEvicted, transient, { name: 'stopped', condition: 'overloaded', retryable: true } as const])(
    'after a $condition stop, waits however long it takes, then retries once on the next key press',
    (status) => {
      const { fake, stop } = renderRetry()

      stop(status)
      act(() => vi.advanceTimersByTime(3 * HOUR))

      expect(fake.mocks.retry).not.toHaveBeenCalled()

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }))
      })

      expect(fake.mocks.retry).toHaveBeenCalledTimes(1)
      expect(logger.info).toHaveBeenCalledWith(expect.any(String), {
        condition: status.condition,
        trigger: 'activity',
      })
    },
  )

  test.each<[string, () => void, DocumentVisibilityState]>([
    ['a pointer press', () => window.dispatchEvent(new Event('pointerdown')), 'visible'],
    ['a pointer move', () => window.dispatchEvent(new Event('pointermove')), 'visible'],
    ['a wheel turn', () => window.dispatchEvent(new Event('wheel')), 'visible'],
    ['the tab becoming visible', () => setVisibility('visible'), 'hidden'],
  ])('retries on %s', (_, activity, visibility) => {
    const { fake, stop } = renderRetry()
    act(() => setVisibility(visibility))
    stop()
    act(() => vi.advanceTimersByTime(HOUR))

    act(activity)

    expect(fake.mocks.retry).toHaveBeenCalledTimes(1)
  })

  test('a stop while offline waits, asking for no activity, and retries once the browser is back online', () => {
    const { fake, stop, result } = renderRetry()
    act(() => setOnline(false))
    stop()

    expect(result.current).toBe(false)
    act(pointerDown)
    act(() => setVisibility('visible'))
    expect(fake.mocks.retry).not.toHaveBeenCalled()

    act(() => setOnline(true))

    expect(fake.mocks.retry).toHaveBeenCalledTimes(1)
    expect(logger.info).toHaveBeenCalledWith(expect.any(String), { condition: 'transient', trigger: 'online' })
  })

  test('going offline after the stop stops asking for activity, and online asks again while hidden', () => {
    const { fake, stop, result } = renderRetry()
    stop()
    expect(result.current).toBe(true)

    act(() => setOnline(false))
    expect(result.current).toBe(false)

    act(() => setVisibility('hidden'))
    act(() => setOnline(true))

    expect(fake.mocks.retry).not.toHaveBeenCalled()
    expect(result.current).toBe(true)
  })

  test('nothing retries while the tab is hidden', () => {
    const { fake, stop } = renderRetry()
    act(() => setVisibility('hidden'))
    stop()

    act(() => setOnline(true))
    act(pointerDown)

    expect(fake.mocks.retry).not.toHaveBeenCalled()
  })

  test('says it waits for activity from the stop until the retry', () => {
    const { stop, result } = renderRetry()
    expect(result.current).toBe(false)

    stop()
    expect(result.current).toBe(true)

    act(() => {
      window.dispatchEvent(new Event('pointermove'))
    })
    expect(result.current).toBe(false)
  })

  test('stops waiting when the session leaves the stop by other means', () => {
    const { fake, stop, result } = renderRetry()
    stop()

    act(() => fake.setSnapshot({ status: { name: 'connecting' } }))

    expect(result.current).toBe(false)
  })

  test('the tab becoming hidden is not activity', () => {
    const { fake, stop } = renderRetry()
    stop()

    act(() => setVisibility('hidden'))

    expect(fake.mocks.retry).not.toHaveBeenCalled()
  })

  test.each<[string, SessionStatus]>([
    ['connected', { name: 'connected' }],
    ['opening', { name: 'opening' }],
    ['paused', { name: 'paused' }],
    ['stopped for infrastructureDegraded', { name: 'stopped', condition: 'infrastructureDegraded', retryable: true }],
    ['stopped, not retryable', { name: 'stopped', condition: 'authExpired', retryable: false }],
  ])('activity, online or visible while %s retries nothing, nor asks for activity', (_, status) => {
    const { fake, result } = renderRetry()
    act(() => fake.setSnapshot({ status }))

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
      pointerDown()
      setOnline(true)
      setVisibility('visible')
    })

    expect(fake.mocks.retry).not.toHaveBeenCalled()
    expect(result.current).toBe(false)
  })

  test('a session already retried by other means is not retried again', () => {
    const { fake, stop } = renderRetry()
    stop()
    act(() => fake.setSnapshot({ status: { name: 'connecting' } }))

    act(pointerDown)

    expect(fake.mocks.retry).not.toHaveBeenCalled()
  })

  test('a stop whose retry has not left it yet is not retried again on later snapshots and triggers', () => {
    const { fake, stop } = renderRetry()
    fake.mocks.retry.mockImplementation(async () => {})
    stop()
    act(pointerDown)

    act(() => fake.setSnapshot({ delivery: 'pending' }))
    act(() => {
      pointerDown()
      setOnline(true)
      setVisibility('visible')
    })

    expect(fake.mocks.retry).toHaveBeenCalledTimes(1)
  })

  test('a stop after the session held a connection again is retried on the activity after it, at once', () => {
    const { fake, stop } = renderRetry()
    stop(idleEvicted)
    act(pointerDown)
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    act(() => vi.advanceTimersByTime(AUTO_RETRY_FIRST_WAIT_MS))

    stop(idleEvicted)
    act(pointerDown)

    expect(fake.mocks.retry).toHaveBeenCalledTimes(2)
  })

  test('stops in a row with no connection between are retried ever less often: waits 30 s, then doubling, at most 10 min', () => {
    const { fake, stop, result } = renderRetry()
    const retriedAt: number[] = []
    const start = Date.now()
    fake.mocks.retry.mockImplementation(async () => {
      retriedAt.push(Date.now() - start)
      fake.setSnapshot({ status: { name: 'connecting' } })
    })

    // Each retry stops again at once, and the user keeps moving the pointer every second for half an hour
    for (let second = 0; second < 30 * 60; second++) {
      if (fake.session.getSnapshot().status.name !== 'stopped') {
        stop()
      }
      act(pointerDown)
      act(() => vi.advanceTimersByTime(1000))
    }

    const waits = retriedAt.slice(1).map((at, index) => at - retriedAt[index])
    expect(waits.slice(0, 6)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000, AUTO_RETRY_MAX_WAIT_MS])
    expect(Math.min(...waits)).toBe(AUTO_RETRY_FIRST_WAIT_MS)
    expect(Math.max(...waits)).toBe(AUTO_RETRY_MAX_WAIT_MS)
    // During a wait, nothing covers the document
    stop()
    expect(result.current).toBe(false)
  })

  test('the wait after a retry that stopped again asks for activity once over, and online retries then too', () => {
    const { fake, stop, result } = renderRetry()
    stop()
    act(pointerDown)
    stop()
    expect(result.current).toBe(false)

    act(() => setOnline(true))
    expect(fake.mocks.retry).toHaveBeenCalledTimes(1)

    act(() => vi.advanceTimersByTime(AUTO_RETRY_FIRST_WAIT_MS))
    expect(result.current).toBe(true)

    act(() => setOnline(true))
    expect(fake.mocks.retry).toHaveBeenCalledTimes(2)
  })

  test('holding a connection for 30 s starts the waits over', () => {
    const { fake, stop } = renderRetry()
    stop()
    act(pointerDown)
    stop()
    act(() => vi.advanceTimersByTime(AUTO_RETRY_FIRST_WAIT_MS))
    act(pointerDown)
    expect(fake.mocks.retry).toHaveBeenCalledTimes(2)

    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    act(() => vi.advanceTimersByTime(AUTO_RETRY_FIRST_WAIT_MS))
    stop()
    act(pointerDown)

    expect(fake.mocks.retry).toHaveBeenCalledTimes(3)
  })

  test('a stop right after each connect still waits longer each time', () => {
    const { fake, stop } = renderRetry()
    const retriedAt: number[] = []
    const start = Date.now()
    fake.mocks.retry.mockImplementation(async () => {
      retriedAt.push(Date.now() - start)
      fake.setSnapshot({ status: { name: 'connecting' } })
    })

    // Each retry connects, then stops 5 s later, and the user keeps moving the pointer every second for 10 minutes
    stop()
    for (let second = 0; second < 10 * 60; second++) {
      const { name } = fake.session.getSnapshot().status
      if (name === 'connecting') {
        act(() => fake.setSnapshot({ status: { name: 'connected' } }))
      } else if (name === 'connected' && Date.now() - start - retriedAt[retriedAt.length - 1] >= 5000) {
        stop()
      }
      act(pointerDown)
      act(() => vi.advanceTimersByTime(1000))
    }

    const waits = retriedAt.slice(1).map((at, index) => at - retriedAt[index])
    expect(waits.slice(0, 4)).toEqual([30_000, 60_000, 120_000, 240_000])
  })

  test("a stop after the user's own retry of the last one, with no connection between, waits too", () => {
    const { fake, stop, result } = renderRetry()
    stop()
    // Try again, from the status bar
    act(() => fake.setSnapshot({ status: { name: 'connecting' } }))
    act(() => vi.advanceTimersByTime(1000))
    stop()

    expect(result.current).toBe(false)
    act(pointerDown)
    expect(fake.mocks.retry).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(AUTO_RETRY_FIRST_WAIT_MS - 1000))
    act(pointerDown)
    expect(fake.mocks.retry).toHaveBeenCalledTimes(1)
  })

  test('tells the stops it retried from the others', () => {
    const { fake, stop } = renderRetry()
    stop()
    const retried = fake.session.getSnapshot().status
    act(pointerDown)
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    stop()
    const leftByTryAgain = fake.session.getSnapshot().status

    expect(wasRetriedByDoc2(retried)).toBe(true)
    expect(wasRetriedByDoc2(leftByTryAgain)).toBe(false)
  })

  test('a retry that fails is logged', async () => {
    const { fake, stop } = renderRetry()
    fake.mocks.retry.mockRejectedValue(new Error('stopped again'))
    stop()

    await act(async () => pointerDown())

    expect(logger.warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error))
  })

  test('after unmount, nothing retries', () => {
    const { fake, stop, unmount } = renderRetry()
    stop()

    unmount()
    act(() => {
      pointerDown()
      setOnline(true)
      setVisibility('visible')
    })

    expect(fake.mocks.retry).not.toHaveBeenCalled()
  })

  test('with no session, does nothing', () => {
    renderHook(() => useAutoRetry(undefined), { wrapper })

    act(pointerDown)
  })
})
