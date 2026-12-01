import { act, renderHook } from '@testing-library/react'

import { captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'

import { createFakeSession } from './createFakeSession'
import { type SessionVisibility, useSessionTelemetry } from './useSessionTelemetry'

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
  })

  test('a stop goes to Sentry with its condition, and enums only', () => {
    const { fake } = renderTelemetry('public')

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))

    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('realtime-sdk-switch', 'Document session stopped', {
      level: 'warning',
      tags: { feature: 'Doc2Session', route: 'doc2', condition: 'transient', retryable: 'true', visibility: 'public' },
      fingerprint: ['doc2-session-stopped', 'transient'],
    })
  })

  test.each(['encryptionFailed', 'clientRejected'] as const)('a %s stop is an error', (condition) => {
    const { fake } = renderTelemetry()

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition, retryable: false } }))

    expect(capture).toHaveBeenCalledWith(
      'realtime-sdk-switch',
      'Document session stopped',
      expect.objectContaining({ level: 'error' }),
    )
  })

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
