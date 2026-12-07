import { act, render, renderHook } from '@testing-library/react'

import { captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'

import { type EngineChoice, getPickedEngine } from '~/utils/engine'
import { FALLBACK_STORAGE_KEY, type FallbackPin } from '~/utils/engineFallback'

import { EngineFallbackBoundary } from '../__components/EngineFallbackBoundary'
import { createFakeSession } from './createFakeSession'
import type { DocumentSession, LoaderStatus } from './loadDocument'
import { pageReload, resetEngineFallbackForTests, useEngineFallback } from './useEngineFallback'

vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
  ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
  captureInitiativeMessage: vi.fn(),
}))
vi.mock('~/utils/engine', () => ({ getPickedEngine: vi.fn() }))
vi.mock('@proton/components/containers/app/LoaderPage', () => ({ default: () => <div>loader page</div> }))

const APP_VERSION = '5.0.0+abcdefg'
const DAY = 24 * 60 * 60 * 1000
const encryptionFailed = { name: 'stopped', condition: 'encryptionFailed', retryable: false } as const

function storedPin(): FallbackPin | null {
  const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
  return raw ? JSON.parse(raw) : null
}

function loading(session?: DocumentSession): LoaderStatus {
  return { name: 'loading', step: 'catchUp', session }
}

function revealed(session: DocumentSession): LoaderStatus {
  return {
    name: 'revealed',
    session,
    node: {} as never,
    role: 'Editor',
    editorInvoker: {} as never,
    editRefused: false,
  }
}

function renderFallback(initial: LoaderStatus, visibility: 'private' | 'public' = 'private') {
  const showAlert = vi.fn()
  const rendered = renderHook(
    ({ status }) => useEngineFallback({ status, visibility, appVersion: APP_VERSION, showAlert }),
    { initialProps: { status: initial } },
  )
  return { showAlert, ...rendered }
}

describe('useEngineFallback', () => {
  let reload: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetEngineFallbackForTests()
    localStorage.removeItem(FALLBACK_STORAGE_KEY)
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v1', reason: 'flag' })
    vi.mocked(captureInitiativeMessage).mockClear()
    reload = vi.spyOn(pageReload, 'reload').mockImplementation(() => {})
  })

  afterEach(() => {
    reload.mockRestore()
  })

  test.each(['editorFailed', 'unreadableUpdate', 'clientFailed'] as const)(
    'a Loader failure of v1 its own, %s, pins v0 and reloads, showing the boot screen',
    (reason) => {
      const { result } = renderFallback({ name: 'failed', reason })

      expect(reload).toHaveBeenCalledTimes(1)
      expect(result.current).toBe(true)
      expect(storedPin()).toMatchObject({
        cause: reason,
        phase: 'boot',
        visibility: 'private',
        appVersion: APP_VERSION,
        reported: false,
      })
      // Reported from the v0 load the reload opens
      expect(captureInitiativeMessage).not.toHaveBeenCalled()
    },
  )

  test("an editorFailed of the frame step keeps how the step waited in the pin, for the v0 load's report", () => {
    const frameWait = { rule: 'loaded', sinceLoadMs: 5_012, hidden: true } as const
    renderFallback({ name: 'failed', reason: 'editorFailed', frameWait })

    expect(reload).toHaveBeenCalledTimes(1)
    expect(storedPin()).toMatchObject({ cause: 'editorFailed', frameWait })
  })

  test.each([
    'noAccess',
    'notFound',
    'appOutdated',
    'unreachable',
    'bootstrapFailed',
    'unsupported',
    'spreadsheet',
  ] as const)("%s is the server's, the network's or the user's, not v1's: nothing falls back", (reason) => {
    const { result } = renderFallback({ name: 'failed', reason })

    expect(reload).not.toHaveBeenCalled()
    expect(result.current).toBe(false)
    expect(storedPin()).toBeNull()
  })

  test.each(['encryptionFailed', 'clientRejected', 'internalError'] as const)(
    'a %s stop before the Reveal Point falls back, from a public link too',
    (condition) => {
      const fake = createFakeSession({ status: { name: 'stopped', condition, retryable: false } })
      renderFallback(loading(fake.session), 'public')

      expect(reload).toHaveBeenCalledTimes(1)
      expect(storedPin()).toMatchObject({ cause: condition, phase: 'boot', visibility: 'public' })
    },
  )

  test.each(['transient', 'authExpired', 'infrastructureDegraded', 'linkRevoked', 'clientOutdated'] as const)(
    'a %s stop is not a crash',
    (condition) => {
      const fake = createFakeSession({ status: { name: 'stopped', condition, retryable: true } })
      renderFallback(revealed(fake.session))

      expect(reload).not.toHaveBeenCalled()
      expect(storedPin()).toBeNull()
    },
  )

  test('a fatal stop after the Reveal Point with every edit delivered reloads', () => {
    const fake = createFakeSession({ status: { name: 'connected' }, delivery: 'synced' })
    renderFallback(revealed(fake.session))

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'clientRejected', retryable: false } }))

    expect(reload).toHaveBeenCalledTimes(1)
    expect(storedPin()).toMatchObject({ cause: 'clientRejected', phase: 'live' })
  })

  test('with unsent edits it pins v0 and reports at once, but never reloads; the alert asks to refresh', () => {
    const fake = createFakeSession({ status: { name: 'connected' }, delivery: 'pending' })
    const { result, showAlert } = renderFallback(revealed(fake.session))

    act(() => fake.setSnapshot({ status: { name: 'stopped', condition: 'clientRejected', retryable: false } }))

    expect(reload).not.toHaveBeenCalled()
    expect(result.current).toBe(false)
    expect(storedPin()).toMatchObject({ cause: 'clientRejected', phase: 'live', reported: true })
    expect(captureInitiativeMessage).toHaveBeenCalledTimes(1)
    expect(captureInitiativeMessage).toHaveBeenCalledWith('realtime-sdk-switch', 'Document fell back to v0', {
      level: 'error',
      tags: { feature: 'Doc2Fallback', engine: 'v1', cause: 'clientRejected', phase: 'live', visibility: 'private' },
      fingerprint: ['doc2-fallback', 'clientRejected'],
    })
    expect(showAlert).toHaveBeenCalledTimes(1)
  })

  test("after encryptionFailed with unsent edits, useStopFollowUps' own alert asks: no second one", () => {
    const fake = createFakeSession({ status: { name: 'connected' } })
    const { showAlert } = renderFallback(revealed(fake.session))

    act(() => fake.setSnapshot({ status: encryptionFailed, delivery: 'failed' }))

    expect(reload).not.toHaveBeenCalled()
    expect(storedPin()).toMatchObject({ cause: 'encryptionFailed', reported: true })
    expect(showAlert).not.toHaveBeenCalled()
  })

  test('falls back once per load', () => {
    const fake = createFakeSession({ status: { name: 'connected' } })
    const { rerender } = renderFallback(loading(fake.session))

    act(() => fake.setSnapshot({ status: encryptionFailed }))
    rerender({ status: { name: 'failed', reason: 'editorFailed' } })

    expect(reload).toHaveBeenCalledTimes(1)
    expect(storedPin()).toMatchObject({ cause: 'encryptionFailed' })
  })

  test.each<[string, EngineChoice | undefined]>([
    ['the override, so QA sees the crash', { engine: 'v1', reason: 'override' }],
    ['no pick', undefined],
  ])('a load whose engine came from %s never falls back', (_, picked) => {
    vi.mocked(getPickedEngine).mockReturnValue(picked)
    renderFallback({ name: 'failed', reason: 'editorFailed' })

    expect(reload).not.toHaveBeenCalled()
    expect(storedPin()).toBeNull()
  })

  test('the loop guard: no second automatic fallback within a day, whatever the app version', () => {
    const earlier = { cause: 'editorFailed', phase: 'boot', visibility: 'private', reported: true }
    localStorage.setItem(
      FALLBACK_STORAGE_KEY,
      JSON.stringify({ ...earlier, at: Date.now() - DAY + 60_000, appVersion: '4.9.9+0000000' }),
    )
    const { result } = renderFallback({ name: 'failed', reason: 'editorFailed' })

    expect(reload).not.toHaveBeenCalled()
    expect(result.current).toBe(false)
    expect(storedPin()).toMatchObject({ appVersion: '4.9.9+0000000' })
  })

  test('past the guard, a crash on a newer version falls back again', () => {
    const earlier = { cause: 'editorFailed', phase: 'boot', visibility: 'private', reported: true }
    localStorage.setItem(
      FALLBACK_STORAGE_KEY,
      JSON.stringify({ ...earlier, at: Date.now() - DAY - 60_000, appVersion: '4.9.9+0000000' }),
    )
    renderFallback({ name: 'failed', reason: 'unreadableUpdate' })

    expect(reload).toHaveBeenCalledTimes(1)
    expect(storedPin()).toMatchObject({ cause: 'unreadableUpdate', appVersion: APP_VERSION, reported: false })
  })

  test("a browser that won't keep the pin never reloads, so it can't loop", () => {
    const setItem = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      renderFallback({ name: 'failed', reason: 'editorFailed' })
    } finally {
      setItem.mockRestore()
    }

    expect(reload).not.toHaveBeenCalled()
  })
})

describe('EngineFallbackBoundary', () => {
  let reload: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetEngineFallbackForTests()
    localStorage.removeItem(FALLBACK_STORAGE_KEY)
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v1', reason: 'flag' })
    reload = vi.spyOn(pageReload, 'reload').mockImplementation(() => {})
    vi.mocked(captureInitiativeMessage).mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function Crashing(): never {
    throw new Error('render failed')
  }

  test('an error rendering doc2 falls back: the boot screen while the page reloads', () => {
    const { getByTestId } = render(
      <EngineFallbackBoundary visibility="public">
        <Crashing />
      </EngineFallbackBoundary>,
    )

    expect(getByTestId('boot-screen')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(storedPin()).toMatchObject({ cause: 'renderError', phase: 'boot', visibility: 'public' })
  })

  test("a load that may not fall back throws the error on, to the app's boundary", () => {
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v1', reason: 'override' })

    expect(() =>
      render(
        <EngineFallbackBoundary visibility="private">
          <Crashing />
        </EngineFallbackBoundary>,
      ),
    ).toThrow('render failed')
    expect(reload).not.toHaveBeenCalled()
  })

  function chunkLoadError(): Error {
    const error = new Error('Loading chunk 123 failed.\n(error: https://docs.proton.me/assets/static/123.js)')
    error.name = 'ChunkLoadError'
    return error
  }

  test.each([
    ['JS', chunkLoadError()],
    ['CSS', Object.assign(new Error('Loading CSS chunk 123 failed.'), { code: 'CSS_CHUNK_LOAD_FAILED' })],
    ['native import', new TypeError('Failed to fetch dynamically imported module: https://localhost/doc2/page.tsx')],
  ])("a %s chunk that fails to load isn't a v1 crash: thrown on, no pin, no report", (_kind, error) => {
    function FailedChunk(): never {
      throw error
    }

    expect(() =>
      render(
        <EngineFallbackBoundary visibility="private">
          <FailedChunk />
        </EngineFallbackBoundary>,
      ),
    ).toThrow(error)
    expect(reload).not.toHaveBeenCalled()
    expect(storedPin()).toBeNull()
    expect(captureInitiativeMessage).not.toHaveBeenCalled()
  })

  test("an error rendering doc2 while the browser is offline isn't a v1 crash", () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    expect(() =>
      render(
        <EngineFallbackBoundary visibility="private">
          <Crashing />
        </EngineFallbackBoundary>,
      ),
    ).toThrow('render failed')
    expect(reload).not.toHaveBeenCalled()
    expect(storedPin()).toBeNull()
  })

  test('renders its children while nothing fails', () => {
    const { getByText } = render(
      <EngineFallbackBoundary visibility="private">
        <p>document</p>
      </EngineFallbackBoundary>,
    )

    expect(getByText('document')).toBeInTheDocument()
  })
})
