import { renderHook } from '@testing-library/react'

import OpenTracer from '@proton/docs-shared/Tracer/Module'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { captureInitiativeMessage, setSentryTags } from '@proton/shared/lib/helpers/sentry'
import { useFlag } from '@proton/unleash/useFlag'

import config from '~/config'

import { type EngineInputs, chooseEngine, getPickedEngine, resetPickedEngineForTests, useEngine } from './engine'
import { FALLBACK_STORAGE_KEY, type FallbackPin } from './engineFallback'

let mockFlagsStatus = { flagsReady: true, flagsError: null as unknown }
vi.mock('@unleash/proxy-client-react', async () => ({
  ...(await vi.importActual('@unleash/proxy-client-react')),
  useFlagsStatus: () => mockFlagsStatus,
}))
vi.mock('@proton/shared/lib/env', async () => ({
  ...(await vi.importActual('@proton/shared/lib/env')),
  isDevOrBlack: vi.fn(() => false),
}))
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }))
let mockVersionCookie: string | undefined
vi.mock('@proton/account/earlyAccess/versionCookie', () => ({
  get versionCookieAtLoad() {
    return mockVersionCookie
  },
}))
vi.mock('@proton/shared/lib/helpers/sentry', () => ({
  setSentryTags: vi.fn(),
  captureInitiativeMessage: vi.fn(),
  SentryRealtimeInitiatives: { SDK_SWITCH: 'realtime-sdk-switch' },
}))
vi.mock('@proton/docs-shared/Tracer/Module', () => ({ default: { trace: vi.fn() } }))

const USER: EngineInputs = {
  search: '?mode=open&volumeId=V&linkId=L',
  storedOverride: null,
  isRealtimeSdkEnabled: false,
  isDevOrBlack: false,
  isAlphaChannel: false,
  isFallbackPinned: false,
}

describe('chooseEngine', () => {
  test.each([
    [{ isRealtimeSdkEnabled: true }, { engine: 'v1', reason: 'flag' }],
    [{ isRealtimeSdkEnabled: false }, { engine: 'v0', reason: 'flag' }],
    // on black too
    [{ isDevOrBlack: true }, { engine: 'v0', reason: 'flag' }],
    [
      { isDevOrBlack: true, isRealtimeSdkEnabled: true },
      { engine: 'v1', reason: 'flag' },
    ],
  ])('%j -> %j', (inputs, expected) => {
    expect(chooseEngine({ ...USER, ...inputs })).toEqual(expected)
  })

  describe('the ?engine= override', () => {
    test.each([
      ['dev or black', { isDevOrBlack: true }],
      ['the alpha release channel', { isAlphaChannel: true }],
    ])('%s: forces the engine it names', (_, allowed) => {
      expect(chooseEngine({ ...USER, ...allowed, search: `${USER.search}&engine=v1` })).toEqual({
        engine: 'v1',
        reason: 'override',
      })
      expect(
        chooseEngine({ ...USER, ...allowed, isRealtimeSdkEnabled: true, search: `${USER.search}&engine=v0` }),
      ).toEqual({ engine: 'v0', reason: 'override' })
    })

    test.each([
      ['dev or black', { isDevOrBlack: true }],
      ['the alpha release channel', { isAlphaChannel: true }],
    ])("%s: the browser's docs-engine forces it too, and ?engine= wins over it", (_, allowed) => {
      expect(chooseEngine({ ...USER, ...allowed, isRealtimeSdkEnabled: true, storedOverride: 'v0' })).toEqual({
        engine: 'v0',
        reason: 'override',
      })
      expect(chooseEngine({ ...USER, ...allowed, storedOverride: 'v0', search: '?engine=v1' })).toEqual({
        engine: 'v1',
        reason: 'override',
      })
      expect(chooseEngine({ ...USER, ...allowed, isRealtimeSdkEnabled: true, storedOverride: 'legacy' })).toEqual({
        engine: 'v1',
        reason: 'flag',
      })
    })

    test("beta and live: the browser's docs-engine is ignored too", () => {
      expect(chooseEngine({ ...USER, isRealtimeSdkEnabled: true, storedOverride: 'v0' })).toEqual({
        engine: 'v1',
        reason: 'flag',
      })
    })

    test('beta, live and anyone else: ignored, so the rollout share stays exact', () => {
      expect(chooseEngine({ ...USER, search: `${USER.search}&engine=v1` })).toEqual({ engine: 'v0', reason: 'flag' })
      expect(chooseEngine({ ...USER, isRealtimeSdkEnabled: true, search: `${USER.search}&engine=v0` })).toEqual({
        engine: 'v1',
        reason: 'flag',
      })
    })

    test.each(['legacy', 'doc2', 'V1', '1', ''])('engine=%s names no engine: ignored', (value) => {
      expect(chooseEngine({ ...USER, isAlphaChannel: true, search: `?engine=${value}` })).toEqual({
        engine: 'v0',
        reason: 'flag',
      })
    })
  })

  describe('the fallback pin', () => {
    test('v1 crashed in this browser: v0, whatever the flag', () => {
      expect(chooseEngine({ ...USER, isRealtimeSdkEnabled: true, isFallbackPinned: true })).toEqual({
        engine: 'v0',
        reason: 'fallback',
      })
    })

    test('the override wins over it, so QA still reaches v1', () => {
      expect(chooseEngine({ ...USER, isDevOrBlack: true, isFallbackPinned: true, search: '?engine=v1' })).toEqual({
        engine: 'v1',
        reason: 'override',
      })
    })
  })

  test.each(['?type=spreadsheet', '?type=sheet&engine=v1', '?mode=open&volumeId=V&linkId=L&type=sheet'])(
    '%s: a spreadsheet, always v0, whatever the flag or the override',
    (search) => {
      expect(
        chooseEngine({
          ...USER,
          search,
          isRealtimeSdkEnabled: true,
          isDevOrBlack: true,
          isAlphaChannel: true,
        }),
      ).toEqual({ engine: 'v0', reason: 'sheet' })
    },
  )
})

describe('useEngine', () => {
  let flags: Record<string, boolean>

  beforeEach(() => {
    resetPickedEngineForTests()
    mockVersionCookie = undefined
    flags = { DocsRealtimeSdkEnabled: true }
    mockFlagsStatus = { flagsReady: true, flagsError: null }
    vi.mocked(useFlag).mockImplementation((name) => flags[name] ?? false)
    vi.mocked(isDevOrBlack).mockReturnValue(false)
    vi.mocked(setSentryTags).mockClear()
    vi.mocked(OpenTracer.trace).mockClear()
    vi.mocked(captureInitiativeMessage).mockClear()
    localStorage.removeItem(FALLBACK_STORAGE_KEY)
  })

  function render() {
    return renderHook(() => useEngine({ search: USER.search }))
  }

  test('waits until the flags are ready, then picks', () => {
    mockFlagsStatus = { flagsReady: false, flagsError: null }
    const { result, rerender } = render()

    expect(result.current).toBeUndefined()
    expect(getPickedEngine()).toBeUndefined()

    mockFlagsStatus = { flagsReady: true, flagsError: null }
    rerender()

    expect(result.current).toEqual({ engine: 'v1', reason: 'flag' })
  })

  test('picks from the flags as they are when Unleash failed', () => {
    flags = {}
    mockFlagsStatus = { flagsReady: false, flagsError: new Error('Unleash is down') }
    const { result } = render()

    expect(result.current).toEqual({ engine: 'v0', reason: 'flag' })
  })

  test('keeps the engine it picked when the flag changes later in the load', () => {
    const { result, rerender } = render()
    flags = { DocsRealtimeSdkEnabled: false }
    rerender()

    expect(result.current).toEqual({ engine: 'v1', reason: 'flag' })
  })

  test("keeps it across a remount of the page, as the app's navigations may do", () => {
    render().unmount()
    flags = { DocsRealtimeSdkEnabled: false }

    expect(render().result.current).toEqual({ engine: 'v1', reason: 'flag' })
  })

  test.each([
    ['alpha', { engine: 'v1', reason: 'override' }],
    ['beta', { engine: 'v0', reason: 'flag' }],
    [undefined, { engine: 'v0', reason: 'flag' }],
  ])('with the early-access Tag cookie %s at load, ?engine= gives %j', (tag, expected) => {
    mockVersionCookie = tag
    flags = { DocsRealtimeSdkEnabled: false }
    const { result } = renderHook(() => useEngine({ search: '?engine=v1' }))

    expect(result.current).toEqual(expected)
  })

  test("reads the browser's docs-engine, where the override is honoured", () => {
    vi.mocked(isDevOrBlack).mockReturnValue(true)
    localStorage.setItem('docs-engine', 'v0')
    try {
      expect(render().result.current).toEqual({ engine: 'v0', reason: 'override' })
    } finally {
      localStorage.removeItem('docs-engine')
    }
  })

  test("tags Sentry's events with the engine, and traces the pick once", () => {
    const { rerender } = render()
    rerender()

    expect(setSentryTags).toHaveBeenCalledTimes(1)
    expect(setSentryTags).toHaveBeenCalledWith({ engine: 'v1' })
    expect(OpenTracer.trace).toHaveBeenCalledTimes(1)
    expect(OpenTracer.trace).toHaveBeenCalledWith('boot_engine_picked', { engine: 'v1', reason: 'flag' })
  })

  describe('after a fallback', () => {
    const PIN: FallbackPin = {
      cause: 'editorFailed',
      phase: 'boot',
      visibility: 'private',
      at: Date.now() - 1000,
      appVersion: config.APP_VERSION,
      reported: false,
    }

    function storePin(pin: Partial<FallbackPin> = {}) {
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify({ ...PIN, ...pin }))
    }

    test('picks v0, and reports the fallback to Sentry once, as v1, from this load', () => {
      storePin()
      const { result, rerender } = render()
      rerender()
      resetPickedEngineForTests()
      render()

      expect(result.current).toEqual({ engine: 'v0', reason: 'fallback' })
      expect(captureInitiativeMessage).toHaveBeenCalledTimes(1)
      expect(captureInitiativeMessage).toHaveBeenCalledWith('realtime-sdk-switch', 'Document fell back to v0', {
        level: 'error',
        tags: { feature: 'Doc2Fallback', engine: 'v1', cause: 'editorFailed', phase: 'boot', visibility: 'private' },
        fingerprint: ['doc2-fallback', 'editorFailed'],
      })
      expect(JSON.parse(localStorage.getItem(FALLBACK_STORAGE_KEY)!)).toMatchObject({ reported: true })
    })

    test.each([
      ['another app version', { appVersion: '4.9.9+0000000' }],
      ['more than 7 days ago', { at: Date.now() - 8 * 24 * 60 * 60 * 1000 }],
    ])('a pin from %s: the flag again', (_, pin) => {
      storePin(pin)

      expect(render().result.current).toEqual({ engine: 'v1', reason: 'flag' })
      expect(captureInitiativeMessage).not.toHaveBeenCalled()
    })

    test('a pin that reads as none: the flag', () => {
      localStorage.setItem(FALLBACK_STORAGE_KEY, '{"at":"soon"}')

      expect(render().result.current).toEqual({ engine: 'v1', reason: 'flag' })
    })
  })
})
