import { addSentryBreadcrumb, captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'

import {
  type RevealedLoad,
  SLOW_LOAD_MS,
  addLoadStepBreadcrumb,
  reportSlowLoad,
  slowestStep,
} from './loadStepTelemetry'

vi.mock('@proton/shared/lib/helpers/sentry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  addSentryBreadcrumb: vi.fn(),
  captureInitiativeMessage: vi.fn(),
}))

const capture = vi.mocked(captureInitiativeMessage)

function revealedLoad(load: Partial<RevealedLoad> = {}): RevealedLoad {
  return {
    totalMs: 7_400.6,
    steps: { invite: 40.2, node: 610.4, bootstrap: 5_900.5, frame: 3.1, settle: 120 },
    visibility: 'private',
    role: 'Editor',
    updates: 320,
    baseStateBytes: 81_920,
    hidden: false,
    stopped: false,
    ...load,
  }
}

describe('addLoadStepBreadcrumb', () => {
  afterEach(() => vi.clearAllMocks())

  test("records a step's name and rounded duration", () => {
    addLoadStepBreadcrumb('bootstrap', 812.7, false)

    expect(addSentryBreadcrumb).toHaveBeenCalledExactlyOnceWith({
      category: 'doc2.load',
      level: 'info',
      message: 'Document load step done',
      data: { step: 'bootstrap', durationMs: 813 },
    })
  })

  test('records a failed step as an error, without a duration when there is no clock', () => {
    addLoadStepBreadcrumb('node', undefined, true)

    expect(addSentryBreadcrumb).toHaveBeenCalledExactlyOnceWith({
      category: 'doc2.load',
      level: 'error',
      message: 'Document load step failed',
      data: { step: 'node' },
    })
  })
})

describe('reportSlowLoad', () => {
  afterEach(() => vi.clearAllMocks())

  test('reports nothing for a load of 5 s or less', () => {
    reportSlowLoad(revealedLoad({ totalMs: SLOW_LOAD_MS }))

    expect(capture).not.toHaveBeenCalled()
  })

  test('reports a slower load as one info event, one Sentry issue for every slowest step, with rounded durations', () => {
    reportSlowLoad(revealedLoad())

    expect(capture).toHaveBeenCalledExactlyOnceWith('realtime-sdk-switch', 'Document load was slow', {
      level: 'info',
      tags: {
        feature: 'Doc2Load',
        slowestStep: 'bootstrap',
        visibility: 'private',
        role: 'Editor',
        updates: '100s',
        hidden: 'false',
        stopped: 'false',
      },
      extra: {
        totalMs: 7_401,
        stepsMs: { invite: 40, node: 610, bootstrap: 5_901, frame: 3, settle: 120 },
        updates: 320,
        baseStateBytes: 81_920,
      },
      fingerprint: ['doc2-load-slow'],
    })
  })

  test('reports slow loads with different slowest steps under one fingerprint, so Sentry groups them in one issue', () => {
    reportSlowLoad(revealedLoad())
    reportSlowLoad(revealedLoad({ steps: { node: 6_000, bootstrap: 900 } }))

    const [first, second] = capture.mock.calls.map(([, , context]) => context!)
    expect([first.tags!.slowestStep, second.tags!.slowestStep]).toEqual(['bootstrap', 'node'])
    expect(second.fingerprint).toEqual(first.fingerprint)
  })

  test('says whether the page was hidden and the session stopped, for a public load', () => {
    reportSlowLoad(revealedLoad({ visibility: 'public', role: 'Viewer', hidden: true, stopped: true, updates: 1_200 }))

    expect(capture.mock.calls[0][2]?.tags).toMatchObject({
      visibility: 'public',
      role: 'Viewer',
      updates: '1000s',
      hidden: 'true',
      stopped: 'true',
    })
  })
})

describe('slowestStep', () => {
  test('names the step that took longest, or none when no step was measured', () => {
    expect(slowestStep({ node: 10, bootstrap: 30, frame: 20 })).toBe('bootstrap')
    expect(slowestStep({})).toBeUndefined()
  })
})
