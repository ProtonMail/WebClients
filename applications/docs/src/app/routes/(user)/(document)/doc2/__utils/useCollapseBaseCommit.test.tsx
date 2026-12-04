import { act, renderHook } from '@testing-library/react'

import { SquashError } from '@proton-docs/realtime-sdk'

import { createFakeSession } from './createFakeSession'
import { reloadPage } from './reloadPage'
import {
  COLLAPSE_RELOAD_DELIVERY_TIMEOUT_MS,
  type CollapseOrigin,
  useCollapseBaseCommit,
} from './useCollapseBaseCommit'

vi.mock('./reloadPage', () => ({ reloadPage: vi.fn() }))

function renderCollapse(fake = createFakeSession()) {
  const holdLock = vi.fn()
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  const { result } = renderHook(() =>
    useCollapseBaseCommit({ session: fake.session, holdLock, logger: logger as never }),
  )
  return { fake, holdLock, logger, result }
}

/** Lets the collapse's promise chain run */
const settle = () => act(async () => {})

describe('useCollapseBaseCommit', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  test.each<CollapseOrigin>(['sizeLimit', 'history'])(
    'from %s, holds the editor locked, collapses, and reloads at once with every edit delivered, never settling',
    async (origin) => {
      const { fake, holdLock, result } = renderCollapse()
      let settled = false

      act(() => {
        result.current
          .collapse(origin)
          .finally(() => (settled = true))
          .catch(() => {})
      })
      expect(result.current.collapsing).toBe(true)
      expect(holdLock).toHaveBeenCalledWith(true)
      await settle()

      expect(fake.mocks.collapseBaseCommit).toHaveBeenCalledTimes(1)
      expect(reloadPage).toHaveBeenCalledTimes(1)
      expect(settled).toBe(false)
      expect(result.current.collapsing).toBe(true)
      expect(holdLock).not.toHaveBeenCalledWith(false)
    },
  )

  test('waits for pending edits to be delivered before it reloads', async () => {
    const { fake, result } = renderCollapse(createFakeSession({ delivery: 'pending' }))

    act(() => {
      result.current.collapse('sizeLimit').catch(() => {})
    })
    await settle()
    expect(reloadPage).not.toHaveBeenCalled()
    await act(async () => fake.setSnapshot({ delivery: 'degraded' }))
    expect(reloadPage).not.toHaveBeenCalled()

    await act(async () => fake.setSnapshot({ delivery: 'synced' }))

    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  test('reloads once delivery failed, which nothing will deliver', async () => {
    const { fake, result } = renderCollapse(createFakeSession({ delivery: 'pending' }))
    act(() => {
      result.current.collapse('sizeLimit').catch(() => {})
    })
    await settle()

    await act(async () => fake.setSnapshot({ delivery: 'failed' }))

    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  test('reloads anyway after 30 s of undelivered edits, and logs it', async () => {
    vi.useFakeTimers()
    const { logger, result } = renderCollapse(createFakeSession({ delivery: 'pending' }))
    act(() => {
      result.current.collapse('sizeLimit').catch(() => {})
    })
    await settle()

    await act(async () => vi.advanceTimersByTime(COLLAPSE_RELOAD_DELIVERY_TIMEOUT_MS - 1))
    expect(reloadPage).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(1))

    expect(COLLAPSE_RELOAD_DELIVERY_TIMEOUT_MS).toBe(30_000)
    expect(reloadPage).toHaveBeenCalledTimes(1)
    expect(logger.warn).toHaveBeenCalledWith('Reloading after removing older revisions with edits still undelivered')
  })

  test('"unchanged" from the size-limit modal reloads, as "collapsed" does', async () => {
    const { fake, result } = renderCollapse()
    vi.mocked(fake.session.collapseBaseCommit).mockResolvedValue('unchanged')

    act(() => {
      result.current.collapse('sizeLimit').catch(() => {})
    })
    await settle()

    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  test('"unchanged" from version history resolves, gives the editor back, and does not reload', async () => {
    const { fake, holdLock, result } = renderCollapse()
    vi.mocked(fake.session.collapseBaseCommit).mockResolvedValue('unchanged')

    let outcome: unknown
    await act(async () => {
      outcome = await result.current.collapse('history')
    })

    expect(outcome).toEqual({ name: 'unchanged' })
    expect(holdLock).toHaveBeenLastCalledWith(false)
    expect(result.current.collapsing).toBe(false)
    expect(reloadPage).not.toHaveBeenCalled()
  })

  test('a SquashError resolves failed with its reason, gives the editor back, and is logged with it', async () => {
    const { fake, holdLock, logger, result } = renderCollapse()
    const error = new SquashError('wouldStayOverLimit')
    vi.mocked(fake.session.collapseBaseCommit).mockRejectedValue(error)

    let outcome: unknown
    await act(async () => {
      outcome = await result.current.collapse('sizeLimit')
    })

    expect(outcome).toEqual({ name: 'failed', reason: 'wouldStayOverLimit' })
    expect(holdLock).toHaveBeenLastCalledWith(false)
    expect(result.current.collapsing).toBe(false)
    expect(logger.warn).toHaveBeenCalledWith(
      'Failed to remove older revisions',
      { reason: 'wouldStayOverLimit' },
      error,
    )
    expect(reloadPage).not.toHaveBeenCalled()
  })

  test('any other error, such as a throw for a missing signMessage, resolves failed with no reason, logged as an error', async () => {
    const { fake, logger, result } = renderCollapse()
    const error = new Error('no signMessage')
    vi.mocked(fake.session.collapseBaseCommit).mockRejectedValue(error)

    let outcome: unknown
    await act(async () => {
      outcome = await result.current.collapse('history')
    })

    expect(outcome).toEqual({ name: 'failed', reason: undefined })
    expect(logger.error).toHaveBeenCalledWith('Failed to remove older revisions', error)
  })

  test('runs one collapse at a time: a call while one runs does nothing', async () => {
    const { fake, result } = renderCollapse()
    vi.mocked(fake.session.collapseBaseCommit).mockImplementation(() => new Promise(() => {}))

    act(() => {
      result.current.collapse('sizeLimit').catch(() => {})
    })
    let second: unknown = 'pending'
    await act(async () => {
      second = await result.current.collapse('history')
    })

    expect(second).toBeUndefined()
    expect(fake.mocks.collapseBaseCommit).toHaveBeenCalledTimes(1)
  })

  test('never reloads once its viewer has unmounted, as when the user opened another document meanwhile', async () => {
    const fake = createFakeSession({ delivery: 'pending' })
    const holdLock = vi.fn()
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const { result, unmount } = renderHook(() =>
      useCollapseBaseCommit({ session: fake.session, holdLock, logger: logger as never }),
    )
    act(() => {
      result.current.collapse('history').catch(() => {})
    })
    await settle()

    unmount()
    await act(async () => fake.setSnapshot({ delivery: 'synced' }))

    expect(reloadPage).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith('Not reloading after removing older revisions: the document was left')
  })

  test('does nothing without a session', async () => {
    const holdLock = vi.fn()
    const { result } = renderHook(() => useCollapseBaseCommit({ session: undefined, holdLock, logger: {} as never }))

    await act(async () => {
      await result.current.collapse('history')
    })

    expect(holdLock).not.toHaveBeenCalled()
  })
})
