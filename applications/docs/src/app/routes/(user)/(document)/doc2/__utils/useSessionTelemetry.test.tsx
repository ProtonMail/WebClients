import { act, renderHook } from '@testing-library/react'

import metrics from '@proton/metrics/metricsInstance'
import { captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'
import type { RecoveryCondition } from '@proton-docs/realtime-sdk'

import { createFakeSession } from './createFakeSession'
import type { LoaderStatus } from './loadDocument'
import { wasRetriedByDoc2 } from './useAutoRetry'
import { type SessionVisibility, countLoadResult, snakeCase, useSessionTelemetry } from './useSessionTelemetry'

vi.mock('./useAutoRetry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  wasRetriedByDoc2: vi.fn(() => false),
}))

vi.mock('@proton/shared/lib/helpers/sentry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureInitiativeMessage: vi.fn(),
}))

vi.mock('@proton/metrics/metricsInstance', () => ({
  default: {
    processAllRequests: vi.fn(async () => {}),
    docs_realtime_sdk_loads_total: { increment: vi.fn() },
    docs_realtime_sdk_connection_losses_total: { increment: vi.fn() },
    docs_realtime_sdk_session_stops_total: { increment: vi.fn() },
    docs_realtime_sdk_delivery_total: { increment: vi.fn() },
    docs_realtime_sdk_editing_blocked_total: { increment: vi.fn() },
    docs_realtime_sdk_refusals_total: { increment: vi.fn() },
    docs_realtime_sdk_unreadable_updates_total: { increment: vi.fn() },
  },
}))

const capture = vi.mocked(captureInitiativeMessage)

/** Every count sent, as `[metric, labels]`, in the order sent */
function counted() {
  return Object.entries(metrics)
    .flatMap(([name, metric]) => {
      if (!('increment' in metric)) {
        return []
      }
      const { calls, invocationCallOrder } = vi.mocked(metric.increment as (labels: object) => void).mock
      return calls.map(([labels], index) => ({ order: invocationCallOrder[index], count: [name, labels] }))
    })
    .sort((a, b) => a.order - b.order)
    .map(({ count }) => count)
}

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

  test('a stop goes to Sentry with the close code or Docs API code it stopped on', () => {
    const { fake } = renderTelemetry()
    fake.mocks.getDiagnostics.mockReturnValue({
      sdkVersion: '1.0.0',
      entries: [],
      error: undefined,
      stoppedOn: { closeCode: 3009 },
    })

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'infrastructureDegraded', retryable: true } }))

    expect(capture).toHaveBeenCalledWith(
      'realtime-sdk-switch',
      'Document session stopped',
      expect.objectContaining({
        tags: expect.objectContaining({ condition: 'infrastructureDegraded', closeCode: '3009' }),
      }),
    )
    expect(capture.mock.calls[0][2]?.tags).not.toHaveProperty('apiCode')
  })

  test('a stop goes to Sentry with its condition, and enums only', () => {
    const { fake } = renderTelemetry('public')

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))

    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('realtime-sdk-switch', 'Document session stopped', {
      level: 'warning',
      tags: {
        feature: 'Doc2Session',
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
      tags: { feature: 'Doc2Session', condition: 'transient', visibility: 'public', retriedBy: 'other' },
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

  describe('metrics', () => {
    test('each change is counted once, in snake_case, and a snapshot that keeps its value counts nothing', () => {
      const { fake } = renderTelemetry('public')

      act(() =>
        fake.setSnapshot({
          status: { name: 'reconnecting', condition: 'staleBaseCommit', nextAttemptAt: 0, budgetExpiresAt: 0 },
        }),
      )
      act(() =>
        fake.setSnapshot({
          status: { name: 'reconnecting', condition: 'transient', nextAttemptAt: 1, budgetExpiresAt: 0 },
        }),
      )
      act(() => fake.setSnapshot({ delivery: 'degraded' }))
      act(() => fake.setSnapshot({ delivery: 'degraded', participants: [] }))
      act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } }))
      act(() => fake.setSnapshot({ delivery: 'failed' }))

      expect(counted()).toEqual([
        [
          'docs_realtime_sdk_connection_losses_total',
          { condition: 'stale_base_commit', visibility: 'public', hidden: 'false' },
        ],
        ['docs_realtime_sdk_delivery_total', { state: 'degraded', visibility: 'public' }],
        ['docs_realtime_sdk_session_stops_total', { condition: 'transient', retryable: 'true', visibility: 'public' }],
        ['docs_realtime_sdk_delivery_total', { state: 'failed', visibility: 'public' }],
      ])
    })

    test('a connection lost again after it came back counts again', () => {
      const { fake } = renderTelemetry()
      const reconnecting = {
        name: 'reconnecting',
        condition: 'transient',
        nextAttemptAt: 0,
        budgetExpiresAt: 0,
      } as const

      act(() => fake.setSnapshot({ status: reconnecting }))
      act(() => fake.setSnapshot({ status: { name: 'connected' } }))
      act(() => fake.setSnapshot({ status: { ...reconnecting } }))

      expect(vi.mocked(metrics.docs_realtime_sdk_connection_losses_total.increment)).toHaveBeenCalledTimes(2)
    })

    test('a connection lost while the page is hidden counts as hidden', () => {
      const { fake } = renderTelemetry()
      const visibility = vi.spyOn(document, 'visibilityState', 'get')
      const reconnecting = {
        name: 'reconnecting',
        condition: 'transient',
        nextAttemptAt: 0,
        budgetExpiresAt: 0,
      } as const

      visibility.mockReturnValue('hidden')
      act(() => fake.setSnapshot({ status: reconnecting }))
      act(() => fake.setSnapshot({ status: { name: 'connected' } }))
      visibility.mockReturnValue('visible')
      act(() => fake.setSnapshot({ status: { ...reconnecting } }))

      expect(counted()).toEqual([
        [
          'docs_realtime_sdk_connection_losses_total',
          { condition: 'transient', visibility: 'private', hidden: 'true' },
        ],
        [
          'docs_realtime_sdk_connection_losses_total',
          { condition: 'transient', visibility: 'private', hidden: 'false' },
        ],
      ])
      visibility.mockRestore()
    })

    test('editing blocked counts size_locked and incomplete_base_state only, each time it starts', () => {
      const { fake } = renderTelemetry()

      act(() => fake.setSnapshot({ editing: { allowed: false, reason: 'stopped' } }))
      act(() => fake.setSnapshot({ editing: { allowed: false, reason: 'incompleteBaseState' } }))
      act(() => fake.setSnapshot({ editing: { allowed: false, reason: 'incompleteBaseState' } }))
      act(() => fake.setSnapshot({ editing: { allowed: false, reason: 'sizeLocked' } }))
      act(() => fake.setSnapshot({ editing: { allowed: false, reason: 'noBaseState' } }))

      expect(counted()).toEqual([
        ['docs_realtime_sdk_editing_blocked_total', { reason: 'incomplete_base_state', visibility: 'private' }],
        ['docs_realtime_sdk_editing_blocked_total', { reason: 'size_locked', visibility: 'private' }],
      ])
    })

    test('each refusal and unreadable update is counted', () => {
      const { fake } = renderTelemetry()

      act(() => fake.emit('refusal', { reason: 'documentSizeLimitReached', attemptedBytes: 2, limitBytes: 1 }))
      act(() => fake.emit('refusal', { reason: 'updateTooLarge', attemptedBytes: 2, limitBytes: 1 }))
      act(() => fake.emit('updateUnreadable', { uuid: 'UUID', origin: 'baseState' }))
      act(() => fake.emit('updateUnreadable', { uuid: 'UUID', origin: 'live' }))

      expect(counted()).toEqual([
        ['docs_realtime_sdk_refusals_total', { reason: 'document_size_limit_reached', visibility: 'private' }],
        ['docs_realtime_sdk_refusals_total', { reason: 'update_too_large', visibility: 'private' }],
        ['docs_realtime_sdk_unreadable_updates_total', { origin: 'base_state', visibility: 'private' }],
        ['docs_realtime_sdk_unreadable_updates_total', { origin: 'live', visibility: 'private' }],
      ])
    })

    test("a session's state when the hook mounts is counted, and not again when it mounts again", () => {
      const fake = createFakeSession({
        status: { name: 'stopped', condition: 'idleEvicted', retryable: true },
        delivery: 'degraded',
      })

      renderHook(() => useSessionTelemetry(fake.session, 'private')).unmount()
      renderHook(() => useSessionTelemetry(fake.session, 'private'))

      expect(counted()).toEqual([
        [
          'docs_realtime_sdk_session_stops_total',
          { condition: 'idle_evicted', retryable: 'true', visibility: 'private' },
        ],
        ['docs_realtime_sdk_delivery_total', { state: 'degraded', visibility: 'private' }],
      ])
    })

    test("a stop on internalError isn't counted, as the metrics' schema doesn't list it yet", () => {
      const { fake } = renderTelemetry()

      act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'internalError', retryable: false } }))

      expect(counted()).toEqual([])
    })

    test('nothing is counted after unmount', () => {
      const { fake, unmount } = renderTelemetry()
      unmount()

      act(() => fake.setSnapshot({ delivery: 'degraded' }))
      act(() => fake.emit('refusal', { reason: 'incompleteBaseState' }))

      expect(counted()).toEqual([])
    })

    test('the page sends the counts it holds when it is hidden, as before a reload', () => {
      const { unmount } = renderTelemetry()

      window.dispatchEvent(new Event('pagehide'))
      unmount()
      window.dispatchEvent(new Event('pagehide'))

      expect(vi.mocked(metrics.processAllRequests)).toHaveBeenCalledTimes(1)
    })

    test('and when it goes to the background, where a mobile browser may close it without a pagehide', () => {
      renderTelemetry()
      const visibility = vi.spyOn(document, 'visibilityState', 'get')

      visibility.mockReturnValue('visible')
      document.dispatchEvent(new Event('visibilitychange'))
      visibility.mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))

      expect(vi.mocked(metrics.processAllRequests)).toHaveBeenCalledTimes(1)
      visibility.mockRestore()
    })
  })
})

describe('countLoadResult', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  const node = {} as never
  test.each<[string, LoaderStatus[], string | undefined]>([
    [
      'revealed',
      [
        { name: 'loading', step: 'node' },
        { name: 'revealed', node, role: node, session: node, editorInvoker: node, editRefused: false },
      ],
      'revealed',
    ],
    [
      'stopped before the Reveal Point, then revealed after a retry',
      [
        { name: 'stopped', step: 'settle', condition: 'transient', retryable: true },
        { name: 'revealed', node, role: node, session: node, editorInvoker: node, editRefused: false },
      ],
      'stopped',
    ],
    ['failed', [{ name: 'failed', reason: 'editorFailed' }], 'editor_failed'],
    ["failed in the app's own code", [{ name: 'failed', reason: 'clientFailed' }], 'client_failed'],
    ['sent to /sheet', [{ name: 'failed', reason: 'spreadsheet' }], undefined],
    ['trashed', [{ name: 'trashed', node, role: node }], undefined],
    ['redirected', [{ name: 'redirecting' }], undefined],
  ])('a run %s counts that result, and no later one', (_, statuses, result) => {
    const count = countLoadResult('public')

    statuses.forEach(count)
    // Counted only by a run that had no result yet
    count({ name: 'failed', reason: 'notFound' })

    expect(counted()).toEqual([
      ['docs_realtime_sdk_loads_total', { result: result ?? 'not_found', visibility: 'public' }],
    ])
  })
})

test('snakeCase gives the registry its casing', () => {
  expect(snakeCase('staleBaseCommit')).toBe('stale_base_commit')
  expect(snakeCase('transient')).toBe('transient')
})
