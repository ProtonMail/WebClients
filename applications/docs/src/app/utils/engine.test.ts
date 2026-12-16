import { renderHook } from '@testing-library/react'

import OpenTracer from '@proton/docs-shared/Tracer/Module'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { captureInitiativeMessage, setSentryTags } from '@proton/shared/lib/helpers/sentry'
import { useFlag } from '@proton/unleash/useFlag'

import config from '~/config'

import {
  type EngineInputs,
  type SheetEngineInputs,
  changeEngineSetting,
  chooseEngine,
  chooseSheetEngine,
  engineForMetrics,
  getPickedEngine,
  getPickedDefaultEngine,
  isEngineOverrideHonoured,
  readEngineSetting,
  resetPickedEngineForTests,
  resetPickedSheetEngineForTests,
  useEngine,
  useSheetEngine,
} from './engine'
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

  describe("the browser's docs-engine override", () => {
    test.each([
      ['dev or black', { isDevOrBlack: true }],
      ['the alpha release channel', { isAlphaChannel: true }],
    ])('%s: forces the engine it names', (_, allowed) => {
      expect(chooseEngine({ ...USER, ...allowed, storedOverride: 'v1' })).toEqual({ engine: 'v1', reason: 'override' })
      expect(chooseEngine({ ...USER, ...allowed, isRealtimeSdkEnabled: true, storedOverride: 'v0' })).toEqual({
        engine: 'v0',
        reason: 'override',
      })
    })

    test('beta, live and anyone else: ignored, so the rollout share stays exact', () => {
      expect(chooseEngine({ ...USER, storedOverride: 'v1' })).toEqual({ engine: 'v0', reason: 'flag' })
      expect(chooseEngine({ ...USER, isRealtimeSdkEnabled: true, storedOverride: 'v0' })).toEqual({
        engine: 'v1',
        reason: 'flag',
      })
    })

    test.each(['legacy', 'doc2', 'V1', '1', ''])('%j names no engine: ignored', (value) => {
      expect(chooseEngine({ ...USER, isAlphaChannel: true, storedOverride: value })).toEqual({
        engine: 'v0',
        reason: 'flag',
      })
    })

    test('?engine= in the URL is no override any more, on alpha or anywhere', () => {
      expect(
        chooseEngine({ ...USER, isAlphaChannel: true, isDevOrBlack: true, search: `${USER.search}&engine=v1` }),
      ).toEqual({ engine: 'v0', reason: 'flag' })
      expect(chooseEngine({ ...USER, isAlphaChannel: true, storedOverride: 'v0', search: '?engine=v1' })).toEqual({
        engine: 'v0',
        reason: 'override',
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
      expect(chooseEngine({ ...USER, isDevOrBlack: true, isFallbackPinned: true, storedOverride: 'v1' })).toEqual({
        engine: 'v1',
        reason: 'override',
      })
    })
  })

  test.each(['?type=spreadsheet', '?type=sheet', '?mode=open&volumeId=V&linkId=L&type=sheet'])(
    '%s: a spreadsheet, always v0, whatever the flag or the override',
    (search) => {
      expect(
        chooseEngine({
          ...USER,
          search,
          storedOverride: 'v1',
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
  ])("with the early-access Tag cookie %s at load, the browser's docs-engine gives %j", (tag, expected) => {
    mockVersionCookie = tag
    flags = { DocsRealtimeSdkEnabled: false }
    localStorage.setItem('docs-engine', 'v1')
    try {
      expect(render().result.current).toEqual(expected)
    } finally {
      localStorage.removeItem('docs-engine')
    }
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

  test("keeps the engine Default gives, the flag's, for the load too, when the override decided it", () => {
    mockVersionCookie = 'alpha'
    localStorage.setItem('docs-engine', 'v0')
    try {
      expect(render().result.current).toEqual({ engine: 'v0', reason: 'override' })
      expect(getPickedDefaultEngine()).toBe('v1')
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

  test('gives the metrics the engine once the load picks it, and tells who waits for it', () => {
    mockFlagsStatus = { flagsReady: false, flagsError: null }
    const listener = vi.fn()
    engineForMetrics.subscribe(listener)
    const { rerender } = render()

    expect(engineForMetrics.getPicked()).toBeUndefined()
    expect(listener).not.toHaveBeenCalled()

    mockFlagsStatus = { flagsReady: true, flagsError: null }
    rerender()
    rerender()

    expect(engineForMetrics.getPicked()).toBe('v1')
    expect(listener).toHaveBeenCalledTimes(1)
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

    test('a session that stopped as internalError keeps v0 too', () => {
      storePin({ cause: 'internalError', phase: 'live' })
      const { result } = render()

      expect(result.current).toEqual({ engine: 'v0', reason: 'fallback' })
      expect(captureInitiativeMessage).toHaveBeenCalledWith(
        'realtime-sdk-switch',
        'Document fell back to v0',
        expect.objectContaining({ fingerprint: ['doc2-fallback', 'internalError'] }),
      )
    })

    test("an editor frame that didn't answer: its wait in the tags, and the time since its load as extra", () => {
      storePin({ frameWait: { rule: 'loaded', sinceLoadMs: 5_012, hidden: true } })
      render()

      expect(captureInitiativeMessage).toHaveBeenCalledWith('realtime-sdk-switch', 'Document fell back to v0', {
        level: 'error',
        tags: {
          feature: 'Doc2Fallback',
          engine: 'v1',
          cause: 'editorFailed',
          phase: 'boot',
          visibility: 'private',
          frameRule: 'loaded',
          frameHidden: 'yes',
        },
        extra: { frameSinceLoadMs: 5_012 },
        fingerprint: ['doc2-fallback', 'editorFailed'],
      })
    })

    test('a frame that never loaded: the cap, and no time since a load', () => {
      storePin({ frameWait: { rule: 'cap', hidden: false } })
      render()

      expect(captureInitiativeMessage).toHaveBeenCalledWith(
        'realtime-sdk-switch',
        'Document fell back to v0',
        expect.not.objectContaining({ extra: expect.anything() }),
      )
      expect(vi.mocked(captureInitiativeMessage).mock.calls[0][2]?.tags).toMatchObject({
        frameRule: 'cap',
        frameHidden: 'no',
      })
    })

    test("a frame wait that doesn't read as one is left out, and the pin still holds", () => {
      storePin({ frameWait: { rule: 'soon', hidden: 'maybe' } as never })

      expect(render().result.current).toEqual({ engine: 'v0', reason: 'fallback' })
      expect(vi.mocked(captureInitiativeMessage).mock.calls[0][2]?.tags).not.toHaveProperty('frameRule')
    })

    test.each([
      ['another app version', { appVersion: '4.9.9+0000000' }],
      ['more than 7 days ago', { at: Date.now() - 8 * 24 * 60 * 60 * 1000 }],
    ])('a pin from %s: the flag again', (_, pin) => {
      storePin(pin)

      expect(render().result.current).toEqual({ engine: 'v1', reason: 'flag' })
      expect(captureInitiativeMessage).not.toHaveBeenCalled()
    })

    test('with the override on v1, Default gives the pinned v0', () => {
      storePin()
      mockVersionCookie = 'alpha'
      localStorage.setItem('docs-engine', 'v1')
      try {
        expect(render().result.current).toEqual({ engine: 'v1', reason: 'override' })
        expect(getPickedDefaultEngine()).toBe('v0')
      } finally {
        localStorage.removeItem('docs-engine')
      }
    })

    test('a pin that reads as none: the flag', () => {
      localStorage.setItem(FALLBACK_STORAGE_KEY, '{"at":"soon"}')

      expect(render().result.current).toEqual({ engine: 'v1', reason: 'flag' })
    })
  })
})

describe('isEngineOverrideHonoured', () => {
  test.each([
    [true, undefined, true],
    [false, 'alpha', true],
    [false, 'beta', false],
    [false, undefined, false],
  ])('dev or black %s, Tag cookie %s at load: %s', (devOrBlack, tag, expected) => {
    vi.mocked(isDevOrBlack).mockReturnValue(devOrBlack)
    mockVersionCookie = tag

    expect(isEngineOverrideHonoured()).toBe(expected)
  })
})

describe('the Engine setting', () => {
  const reload = vi.fn()

  beforeEach(() => {
    localStorage.removeItem('docs-engine')
    reload.mockClear()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.removeItem('docs-engine')
  })

  test.each([
    [null, 'default'],
    ['v0', 'v0'],
    ['v1', 'v1'],
    ['legacy', 'default'],
  ])('docs-engine %j reads as %s', (stored, expected) => {
    if (stored) {
      localStorage.setItem('docs-engine', stored)
    }

    expect(readEngineSetting()).toBe(expected)
  })

  test.each(['v0', 'v1'] as const)('%s stores the override, then reloads the page', (engine) => {
    expect(changeEngineSetting(engine)).toBe(true)

    expect(localStorage.getItem('docs-engine')).toBe(engine)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('storage that refuses it: nothing stored, no reload, and false', () => {
    const setItem = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      expect(changeEngineSetting('v1')).toBe(false)
      expect(reload).not.toHaveBeenCalled()
    } finally {
      setItem.mockRestore()
    }
  })

  test('Default clears the override, so the flag decides, then reloads the page', () => {
    localStorage.setItem('docs-engine', 'v0')

    changeEngineSetting('default')

    expect(localStorage.getItem('docs-engine')).toBeNull()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

const SHEET_USER: SheetEngineInputs = {
  storedOverride: null,
  isSheetsRealtimeSdkEnabled: false,
  isDevOrBlack: false,
  isAlphaChannel: false,
  isSheetsOnV1Ready: true,
}

describe('chooseSheetEngine', () => {
  test.each([
    [{ isSheetsRealtimeSdkEnabled: true }, { engine: 'v1', reason: 'flag' }],
    [{ isSheetsRealtimeSdkEnabled: false }, { engine: 'v0', reason: 'flag' }],
    [
      { isDevOrBlack: true, storedOverride: 'v1' },
      { engine: 'v1', reason: 'override' },
    ],
    [
      { isAlphaChannel: true, storedOverride: 'v1' },
      { engine: 'v1', reason: 'override' },
    ],
    [
      { isDevOrBlack: true, isSheetsRealtimeSdkEnabled: true, storedOverride: 'v0' },
      { engine: 'v0', reason: 'override' },
    ],
    // beta and live ignore the override
    [{ storedOverride: 'v1' }, { engine: 'v0', reason: 'flag' }],
    [
      { isDevOrBlack: true, storedOverride: 'doc2' },
      { engine: 'v0', reason: 'flag' },
    ],
  ])('once v1 opens sheets, %j -> %j', (inputs, expected) => {
    expect(chooseSheetEngine({ ...SHEET_USER, ...inputs })).toEqual(expected)
  })

  test.each([
    { isSheetsRealtimeSdkEnabled: true },
    { isDevOrBlack: true, storedOverride: 'v1' },
    { isAlphaChannel: true, isSheetsRealtimeSdkEnabled: true, storedOverride: 'v1' },
  ])('until v1 opens sheets, %j -> v0', (inputs) => {
    expect(chooseSheetEngine({ ...SHEET_USER, ...inputs, isSheetsOnV1Ready: false })).toEqual({
      engine: 'v0',
      reason: 'sheet',
    })
  })
})

describe('useSheetEngine', () => {
  beforeEach(() => {
    resetPickedEngineForTests()
    resetPickedSheetEngineForTests()
    mockVersionCookie = undefined
    mockFlagsStatus = { flagsReady: true, flagsError: null }
    vi.mocked(useFlag).mockImplementation((name) => name === 'SheetsRealtimeSdkEnabled')
    vi.mocked(isDevOrBlack).mockReturnValue(true)
    vi.mocked(setSentryTags).mockClear()
    vi.mocked(OpenTracer.trace).mockClear()
    localStorage.setItem('sheets-engine', 'v1')
  })

  afterEach(() => localStorage.removeItem('sheets-engine'))

  test('gives v0 whatever SheetsRealtimeSdkEnabled and sheets-engine say, as v1 opens no sheets yet', () => {
    expect(renderHook(() => useSheetEngine()).result.current).toEqual({ engine: 'v0', reason: 'sheet' })
  })

  test('waits for nothing, so the page renders as before the flags are ready', () => {
    mockFlagsStatus = { flagsReady: false, flagsError: null }

    expect(renderHook(() => useSheetEngine()).result.current).toEqual({ engine: 'v0', reason: 'sheet' })
  })

  test("leaves the text document's pick, Sentry, the traces and the metrics alone", () => {
    renderHook(() => useSheetEngine())

    expect(getPickedEngine()).toBeUndefined()
    expect(engineForMetrics.getPicked()).toBeUndefined()
    expect(setSentryTags).not.toHaveBeenCalled()
    expect(OpenTracer.trace).not.toHaveBeenCalled()
  })
})
