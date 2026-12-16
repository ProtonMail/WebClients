import { act, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { CompatRouter, useLocation, useNavigate } from 'react-router-dom-v5-compat'

import { resetPickedEngineForTests, resetPickedSheetEngineForTests } from '~/utils/engine'

import { type HomepageChrome, HomepageChromeProvider } from '../__utils/homepageChrome'
import { AppRoutes } from './AppContainer'

let mockRealtimeSdkEnabled = true
let mockSheetsRealtimeSdkEnabled = false
let mockVersionCookie: string | undefined
let mockDevOrBlack = false
let mockFlagsStatus = { flagsReady: true, flagsError: null as unknown }
const mounts = { v0: 0, v1: 0 }

vi.mock('@proton/unleash/useFlag', () => ({
  useFlag: (name: string) =>
    (name === 'DocsRealtimeSdkEnabled' && mockRealtimeSdkEnabled) ||
    (name === 'SheetsRealtimeSdkEnabled' && mockSheetsRealtimeSdkEnabled),
}))
vi.mock('@proton/account/earlyAccess/versionCookie', () => ({
  get versionCookieAtLoad() {
    return mockVersionCookie
  },
}))
vi.mock('@unleash/proxy-client-react', async () => ({
  ...(await vi.importActual('@unleash/proxy-client-react')),
  useFlagsStatus: () => mockFlagsStatus,
}))
vi.mock('@proton/shared/lib/env', async () => ({
  ...(await vi.importActual('@proton/shared/lib/env')),
  isDevOrBlack: () => mockDevOrBlack,
}))
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
  ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
  setSentryTags: vi.fn(),
}))
vi.mock('@proton/docs-shared/Tracer/Module', () => ({ default: { trace: vi.fn() } }))
vi.mock('../(document)/doc/page', () => ({ default: () => <Page engine="v0" /> }))
vi.mock('../(document)/doc2/page', () => ({ default: () => <Page engine="v1" /> }))
vi.mock('../(homepage)/recents/page', () => ({ default: () => <div>homepage</div> }))
vi.mock('../(document)/doc2/__components/BootScreen', () => ({
  PrivateBootScreen: () => <div data-testid="boot-screen" />,
}))

/** A document page that counts its mounts and shows the URL it is on */
function Page({ engine }: { engine: 'v0' | 'v1' }) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    mounts[engine] += 1
  }, [engine])
  return (
    <>
      <div data-testid="page">{`${engine} ${pathname}${search}`}</div>
      {/* As doc2's creator does once the document exists */}
      <button
        onClick={() => navigate({ pathname: '/doc', search: '?mode=open&volumeId=V&linkId=NEW' }, { replace: true })}
      >
        created
      </button>
    </>
  )
}

const empty = () => null
/** As the lean bootstrap provides around the app */
const leanChrome: HomepageChrome = {
  topBanners: empty,
  appsDropdown: empty,
  userDropdown: empty,
  headerActions: empty,
  drawerApp: empty,
}

function renderAt(url: string, { lean = false } = {}) {
  const routes = () => (
    <MemoryRouter initialEntries={[url]}>
      <CompatRouter>
        <AppRoutes />
      </CompatRouter>
    </MemoryRouter>
  )
  const app = () => (lean ? <HomepageChromeProvider chrome={leanChrome}>{routes()}</HomepageChromeProvider> : routes())
  const result = render(app())
  return { rerender: () => result.rerender(app()) }
}

describe('AppRoutes: one URL, the engine picked once per load', () => {
  beforeEach(() => {
    resetPickedEngineForTests()
    resetPickedSheetEngineForTests()
    mockRealtimeSdkEnabled = true
    mockSheetsRealtimeSdkEnabled = false
    mockVersionCookie = undefined
    mockDevOrBlack = false
    mockFlagsStatus = { flagsReady: true, flagsError: null }
    mounts.v0 = 0
    mounts.v1 = 0
  })

  test.each([
    ['/doc?mode=open&volumeId=V&linkId=L', true, 'v1'],
    ['/doc?mode=open&volumeId=V&linkId=L', false, 'v0'],
    ['/new', true, 'v1'],
    ['/new', false, 'v0'],
    ['/doc?mode=convert&volumeId=V&linkId=L', true, 'v1'],
    ['/doc?mode=history&volumeId=V&linkId=L', false, 'v0'],
  ])('%s with DocsRealtimeSdkEnabled %s opens on %s, on the same URL', async (url, flag, engine) => {
    mockRealtimeSdkEnabled = flag
    renderAt(url)

    expect(await screen.findByTestId('page')).toHaveTextContent(`${engine} ${url}`)
  })

  test.each([
    ['/sheet?mode=open&volumeId=V&linkId=L', true],
    ['/sheet?mode=open&volumeId=V&linkId=L', false],
    ['/new?type=spreadsheet', true],
  ])('%s, a spreadsheet, stays on v0 (flag %s)', async (url) => {
    renderAt(url)

    expect(await screen.findByTestId('page')).toHaveTextContent(`v0 ${url}`)
  })

  describe('/sheet: v0 until v1 opens sheets', () => {
    const SHEET = '/sheet?mode=open&volumeId=V&linkId=L'
    afterEach(() => localStorage.removeItem('sheets-engine'))

    test.each([
      ['SheetsRealtimeSdkEnabled on', () => (mockSheetsRealtimeSdkEnabled = true)],
      [
        'sheets-engine v1 in dev or on black',
        () => ((mockDevOrBlack = true), localStorage.setItem('sheets-engine', 'v1')),
      ],
      [
        'sheets-engine v1 on the alpha release channel',
        () => ((mockVersionCookie = 'alpha'), localStorage.setItem('sheets-engine', 'v1')),
      ],
      ['docs-engine v1 in dev or on black', () => ((mockDevOrBlack = true), localStorage.setItem('docs-engine', 'v1'))],
    ])('%s: v0, on the same URL', async (_, set) => {
      set()
      try {
        renderAt(SHEET)

        expect(await screen.findByTestId('page')).toHaveTextContent(`v0 ${SHEET}`)
        expect(mounts).toEqual({ v0: 1, v1: 0 })
      } finally {
        localStorage.removeItem('docs-engine')
      }
    })

    test('waits for nothing: no boot screen, even before the flags are ready', async () => {
      mockFlagsStatus = { flagsReady: false, flagsError: null }
      renderAt(SHEET)

      expect(screen.queryByTestId('boot-screen')).not.toBeInTheDocument()
      expect(await screen.findByTestId('page')).toHaveTextContent(`v0 ${SHEET}`)
    })
  })

  describe('on the lean bootstrap, where v0 does not run', () => {
    afterEach(() => localStorage.removeItem('docs-engine'))

    test.each([
      ['DocsRealtimeSdkEnabled off', () => (mockRealtimeSdkEnabled = false)],
      ['docs-engine v0 in dev or on black', () => ((mockDevOrBlack = true), localStorage.setItem('docs-engine', 'v0'))],
    ])('%s: /doc opens on v1', async (_, set) => {
      set()
      renderAt('/doc?mode=open&volumeId=V&linkId=L', { lean: true })

      expect(await screen.findByTestId('page')).toHaveTextContent('v1 /doc?mode=open&volumeId=V&linkId=L')
      expect(mounts).toEqual({ v0: 0, v1: 1 })
    })

    test('opens on v1 without waiting for the flags', async () => {
      mockFlagsStatus = { flagsReady: false, flagsError: null }
      renderAt('/doc?mode=open&volumeId=V&linkId=L', { lean: true })

      expect(screen.queryByTestId('boot-screen')).not.toBeInTheDocument()
      expect(await screen.findByTestId('page')).toHaveTextContent('v1')
    })
  })

  test('waits for the flags on the boot screen, then picks', async () => {
    mockFlagsStatus = { flagsReady: false, flagsError: null }
    const { rerender } = renderAt('/doc?mode=open&volumeId=V&linkId=L')

    expect(screen.getByTestId('boot-screen')).toBeInTheDocument()
    expect(screen.queryByTestId('page')).not.toBeInTheDocument()

    mockFlagsStatus = { flagsReady: true, flagsError: null }
    rerender()

    expect(await screen.findByTestId('page')).toHaveTextContent('v1')
  })

  test('picks v0 when Unleash failed and has the flag off', async () => {
    mockRealtimeSdkEnabled = false
    mockFlagsStatus = { flagsReady: false, flagsError: new Error('Unleash is down') }
    renderAt('/doc?mode=open&volumeId=V&linkId=L')

    expect(await screen.findByTestId('page')).toHaveTextContent('v0')
  })

  test('a flag that flips later in the load never unmounts the page or swaps the engine', async () => {
    const { rerender } = renderAt('/doc?mode=open&volumeId=V&linkId=L')
    expect(await screen.findByTestId('page')).toHaveTextContent('v1')

    mockRealtimeSdkEnabled = false
    await act(async () => rerender())

    expect(screen.getByTestId('page')).toHaveTextContent('v1')
    expect(mounts).toEqual({ v0: 0, v1: 1 })
  })

  test.each([true, false])(
    "the page's own navigation from /new to /doc keeps its engine, even when the flag flipped (flag first %s)",
    async (flag) => {
      mockRealtimeSdkEnabled = flag
      const { rerender } = renderAt('/new')
      const engine = flag ? 'v1' : 'v0'
      expect(await screen.findByTestId('page')).toHaveTextContent(`${engine} /new`)

      mockRealtimeSdkEnabled = !flag
      await act(async () => rerender())
      await act(async () => screen.getByRole('button', { name: 'created' }).click())

      expect(screen.getByTestId('page')).toHaveTextContent(`${engine} /doc?mode=open&volumeId=V&linkId=NEW`)
      expect(mounts[engine]).toBe(1)
    },
  )

  // doc2's old paths are gone: they take the wildcard, as any unknown path
  test.each([true, false])(
    "an old /doc2 link that opens a document goes to /doc, on the flag's engine (flag %s)",
    async (flag) => {
      mockRealtimeSdkEnabled = flag
      renderAt('/doc2?mode=open&volumeId=V&linkId=L')

      const engine = flag ? 'v1' : 'v0'
      expect(await screen.findByTestId('page')).toHaveTextContent(`${engine} /doc?mode=open&volumeId=V&linkId=L`)
      expect(mounts[engine]).toBe(1)
    },
  )

  test.each(['/new2', '/doc2?mode=convert&volumeId=V&linkId=L'])('an old %s goes to the homepage', async (url) => {
    mockRealtimeSdkEnabled = true
    mockDevOrBlack = true
    renderAt(url)

    expect(await screen.findByText('homepage')).toBeInTheDocument()
    expect(mounts.v1).toBe(0)
  })

  test('in dev or on black, /doc follows the flag', async () => {
    mockRealtimeSdkEnabled = false
    mockDevOrBlack = true
    renderAt('/doc?mode=open&volumeId=V&linkId=L')

    expect(await screen.findByTestId('page')).toHaveTextContent('v0')
  })

  describe("the browser's docs-engine override", () => {
    afterEach(() => localStorage.removeItem('docs-engine'))

    test.each([
      ['dev or black', () => (mockDevOrBlack = true)],
      ['the alpha release channel', () => (mockVersionCookie = 'alpha')],
    ])('%s: forces the engine it names, on the same URL', async (_, allow) => {
      allow()
      localStorage.setItem('docs-engine', 'v0')
      renderAt('/doc?mode=open&volumeId=V&linkId=L')

      expect(await screen.findByTestId('page')).toHaveTextContent('v0 /doc?mode=open&volumeId=V&linkId=L')
    })

    test.each(['beta', undefined])('Tag cookie %s, beta or live: ignored', async (tag) => {
      mockVersionCookie = tag
      localStorage.setItem('docs-engine', 'v0')
      renderAt('/doc?mode=open&volumeId=V&linkId=L')

      expect(await screen.findByTestId('page')).toHaveTextContent('v1')
    })

    test('?engine= in the URL forces nothing, even on alpha', async () => {
      mockVersionCookie = 'alpha'
      renderAt('/doc?mode=open&volumeId=V&linkId=L&engine=v0')

      expect(await screen.findByTestId('page')).toHaveTextContent('v1')
    })
  })

  test('the homepage and the wildcard are as before', async () => {
    renderAt('/recents')

    expect(await screen.findByText('homepage')).toBeInTheDocument()
  })
})
