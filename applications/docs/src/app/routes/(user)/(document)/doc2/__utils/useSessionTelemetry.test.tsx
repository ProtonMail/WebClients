import { act, renderHook } from '@testing-library/react'

import { captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'
import type { RecoveryCondition } from '@proton-docs/realtime-sdk'

import { createFakeSession } from './createFakeSession'
import { wasRetriedByDoc2 } from './useAutoRetry'
import { type SessionVisibility, useSessionTelemetry } from './useSessionTelemetry'

vi.mock('./useAutoRetry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  wasRetriedByDoc2: vi.fn(() => false),
}))

vi.mock('@proton/shared/lib/helpers/sentry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureInitiativeMessage: vi.fn(),
}))

const capture = vi.mocked(captureInitiativeMessage)

function renderTelemetry(visibility: SessionVisibility = 'private') {
  const fake = createFakeSession({ status: { name: 'connected' } })
  const rendered = renderHook(() => useSessionTelemetry(fake.session, visibility))
  return { fake, ...rendered }
}

describe('useSessionTelemetry', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.mocked(wasRetriedByDoc2).mockImplementation(() => false)
  })

  test('a stop goes to Sentry with its condition, and enums only', () => {
    const { fake } = renderTelemetry('public')

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))

    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('realtime-sdk-switch', 'Document session stopped', {
      level: 'warning',
      tags: {
        feature: 'Doc2Session',
        route: 'doc2',
        condition: 'transient',
        retryable: 'true',
        autoRetry: 'true',
        visibility: 'public',
      },
      fingerprint: ['doc2-session-stopped', 'transient'],
    })
  })

  test.each(['internalError', 'encryptionFailed', 'clientRejected'] as const)(
    'a %s stop is not reported: the SDK reports it to its own project',
    (condition) => {
      const { fake } = renderTelemetry()

      act(() => fake.setSnapshot({ status: { name: 'stopped', condition, retryable: false } }))
      act(() => fake.setSnapshot({ status: { name: 'connected' } }))

      expect(capture).not.toHaveBeenCalled()
    },
  )

  test.each(['clientOutdated', 'permissionsChanged', 'linkRevoked', 'idleEvicted'] as const)(
    'an expected %s stop is not reported',
    (condition) => {
      const { fake } = renderTelemetry()

      act(() => fake.setSnapshot({ status: { name: 'stopped', condition, retryable: false } }))

      expect(capture).not.toHaveBeenCalled()
    },
  )

  test('each condition is reported once per session, however often it stops for it', () => {
    const { fake } = renderTelemetry()
    const stopped = { name: 'stopped', condition: 'overloaded', retryable: true } as const

    act(() => fake.setSnapshot({ status: stopped }))
    act(() => fake.setSnapshot({ delivery: 'degraded' }))
    act(() => fake.setSnapshot({ status: { name: 'connecting' } }))
    act(() => fake.setSnapshot({ status: { ...stopped } }))
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'authExpired', retryable: false } }))

    expect(capture.mock.calls.map(([, , context]) => context?.tags?.condition)).toEqual(['overloaded', 'authExpired'])
  })

  test.each<[RecoveryCondition, boolean, string]>([
    ['transient', true, 'true'],
    ['overloaded', true, 'true'],
    ['infrastructureDegraded', true, 'false'],
    ['authExpired', false, 'false'],
  ])('a %s stop, retryable: %s, says whether doc2 retries it by itself: %s', (condition, retryable, autoRetry) => {
    const { fake } = renderTelemetry()

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition, retryable } }))

    expect(capture.mock.calls[0][2]?.tags).toMatchObject({ autoRetry })
  })

  test('a session that gets back to connected after a reported stop reports its recovery, once', () => {
    const { fake } = renderTelemetry('public')
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))
    act(() => fake.setSnapshot({ status: { name: 'connecting' } }))
    expect(capture).toHaveBeenCalledTimes(1)

    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    act(() => fake.setSnapshot({ delivery: 'pending' }))

    expect(capture).toHaveBeenCalledTimes(2)
    expect(capture).toHaveBeenLastCalledWith('realtime-sdk-switch', 'Document session recovered', {
      level: 'info',
      tags: { feature: 'Doc2Session', route: 'doc2', condition: 'transient', visibility: 'public', retriedBy: 'other' },
      fingerprint: ['doc2-session-recovered', 'transient'],
    })
  })

  test("a recovery from a stop doc2 retried by itself says so, from the user's Try again not", () => {
    const { fake } = renderTelemetry()
    const autoRetried = { name: 'stopped', condition: 'transient', retryable: true } as const
    vi.mocked(wasRetriedByDoc2).mockImplementation((stop) => stop === autoRetried)

    act(() => fake.setSnapshot({ status: autoRetried }))
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'overloaded', retryable: true } }))
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))

    expect(
      capture.mock.calls
        .filter(([, message]) => message === 'Document session recovered')
        .map(([, , context]) => context?.tags),
    ).toEqual([
      expect.objectContaining({ condition: 'transient', retriedBy: 'doc2' }),
      expect.objectContaining({ condition: 'overloaded', retriedBy: 'other' }),
    ])
  })

  test('a recovery reports each reported stop since the last connection, and none for unreported stops', () => {
    const { fake } = renderTelemetry()
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))
    act(() => fake.setSnapshot({ status: { name: 'connecting' } }))
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'infrastructureDegraded', retryable: true } }))
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    // Stopped again for a condition already reported, then back: neither goes to Sentry
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))
    // An expected stop is no Sentry issue, nor its recovery
    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'idleEvicted', retryable: true } }))
    act(() => fake.setSnapshot({ status: { name: 'connected' } }))

    expect(capture.mock.calls.map(([, message, context]) => [message, context?.tags?.condition])).toEqual([
      ['Document session stopped', 'transient'],
      ['Document session stopped', 'infrastructureDegraded'],
      ['Document session recovered', 'transient'],
      ['Document session recovered', 'infrastructureDegraded'],
    ])
  })

  test('a session already stopped when the hook mounts is reported', () => {
    const fake = createFakeSession({
      status: { name: 'stopped', condition: 'infrastructureDegraded', retryable: true },
    })

    renderHook(() => useSessionTelemetry(fake.session, 'private'))

    expect(capture).toHaveBeenCalledTimes(1)
  })

  test('nothing is reported after unmount, or without a session', () => {
    const { fake, unmount } = renderTelemetry()
    unmount()
    renderHook(() => useSessionTelemetry(undefined, 'private'))

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))

    expect(capture).not.toHaveBeenCalled()
  })
})
