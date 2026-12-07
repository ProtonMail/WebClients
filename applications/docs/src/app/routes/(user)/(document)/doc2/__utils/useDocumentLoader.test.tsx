import { act, renderHook } from '@testing-library/react'

import metrics from '@proton/metrics/metricsInstance'

import { type LoaderDeps, type LoaderIO, loadDocument } from './loadDocument'
import { createFrameLoads, useDocumentLoader } from './useDocumentLoader'

vi.mock('./loadDocument', async () => ({
  ...(await vi.importActual('./loadDocument')),
  loadDocument: vi.fn(async () => {}),
}))

vi.mock('@proton/metrics/metricsInstance', () => ({
  default: { docs_realtime_sdk_loads_total: { increment: vi.fn() } },
}))

describe('useDocumentLoader', () => {
  // So the Loading Screen's first paint says what the run's first step will, and never goes back a stage
  test.each([
    { open: "a member's", deps: {}, step: 'invite' },
    { open: "a share link's", deps: { publicLink: {} }, step: 'node' },
    { open: "a member's, an invite still to check,", deps: { inviteJustAccepted: () => false }, step: 'invite' },
    {
      open: "a member's, after a public link accepted the invite and redirected here,",
      deps: { inviteJustAccepted: () => true },
      step: 'node',
    },
  ])('starts at $open first step, $step', ({ deps, step }) => {
    const { result } = renderHook(() => useDocumentLoader(deps as unknown as LoaderDeps))

    expect(result.current.status).toEqual({ name: 'loading', step })
  })

  test('reads whether an invite was just accepted once, at mount, leaving the marker to the run', () => {
    const inviteJustAccepted = vi.fn(() => true)
    const deps = { inviteJustAccepted } as unknown as LoaderDeps
    const { rerender } = renderHook(() => useDocumentLoader(deps))
    rerender()

    expect(inviteJustAccepted).toHaveBeenCalledTimes(1)
  })

  test("counts the run's result once, as it publishes it, with the page's visibility", () => {
    let io: LoaderIO | undefined
    vi.mocked(loadDocument).mockImplementationOnce(async (_deps, runIO) => {
      io = runIO
    })
    const { result } = renderHook(() => useDocumentLoader({ publicLink: {} } as unknown as LoaderDeps))

    act(() => io?.dispatch({ name: 'failed', reason: 'unreachable' }))
    act(() => io?.dispatch({ name: 'failed', reason: 'notFound' }))

    expect(result.current.status).toEqual({ name: 'failed', reason: 'notFound' })
    expect(vi.mocked(metrics.docs_realtime_sdk_loads_total.increment).mock.calls).toEqual([
      [{ result: 'unreachable', visibility: 'public' }],
    ])
  })

  test("hands the run the frame's load events, as they come", () => {
    const { result } = renderHook(() => useDocumentLoader({} as unknown as LoaderDeps))
    const [, { frameLoads }] = vi.mocked(loadDocument).mock.calls.at(-1)!
    const listener = vi.fn()
    frameLoads.subscribe(listener)
    expect(frameLoads.latestAt()).toBeUndefined()

    result.current.onFrameLoad()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(frameLoads.latestAt()).toEqual(expect.any(Number))
  })
})

describe('createFrameLoads', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test('tells each listener of each load until it unsubscribes, and keeps when the latest came', () => {
    vi.useFakeTimers()
    const loads = createFrameLoads()
    const listener = vi.fn()
    const unsubscribe = loads.subscribe(listener)

    loads.loaded()
    const firstAt = loads.latestAt()!
    vi.advanceTimersByTime(500)
    loads.loaded()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(loads.latestAt()).toBe(firstAt + 500)

    unsubscribe()
    loads.loaded()
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
