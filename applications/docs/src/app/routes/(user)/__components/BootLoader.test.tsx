import { render, screen } from '@testing-library/react'
import { readFileSync } from 'fs'
import { join } from 'path'
import { runInNewContext } from 'vm'

import { setLocation } from '@proton/vitest-config/setLocation'

import { BootLoader } from './BootLoader'

vi.mock('@proton/components/containers/app/LoaderPage', () => ({
  default: ({ text }: { text?: string }) => <div>{text ? `Loader page: ${text}` : 'Loader page'}</div>,
}))

/** A fork's return to the docs app, as the account app sends it, its state saved as `state` when it was asked for */
function forkReturn(state: string) {
  const hash = new URLSearchParams({ selector: 'SELECTOR', state, sk: 'AAECAwQFBgcICQoLDA0ODw' })
  return { pathname: '/login', search: '', hash: `#${hash}` }
}

describe('BootLoader', () => {
  afterEach(() => sessionStorage.clear())

  test.each(['/doc', '/u/1/doc', '/new', '/u/1/new'])(
    "on %s, doc2's boot screen, whichever engine the load picks: the loader page, naming no product",
    (pathname) => {
      render(<BootLoader location={{ pathname, search: '', hash: '' }} />)

      expect(screen.getByTestId('boot-screen')).toBeInTheDocument()
      expect(screen.queryByTestId('loading-screen')).not.toBeInTheDocument()
    },
  )

  test("on /doc after a public link accepted an invite to its document, that type's Loading Screen, as the curtain painted it", () => {
    sessionStorage.setItem('doc2-invite-accepted', JSON.stringify({ node: 'VOLUME/LINK', type: 'doc' }))
    render(
      <BootLoader location={{ pathname: '/u/1/doc', search: '?mode=open&volumeId=VOLUME&linkId=LINK', hash: '' }} />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Opening document…')
    expect(screen.getByTestId('loading-screen-icon-doc')).toBeInTheDocument()
    expect(screen.queryByText(/Loader page/)).not.toBeInTheDocument()
  })

  test.each(['/sheet', '/u/1/sheet', '/recents', '/doc2', '/u/1/new2'])('on %s, the shared loader page', (pathname) => {
    render(<BootLoader location={{ pathname, search: '', hash: '' }} />)

    expect(screen.getByText('Loader page')).toBeInTheDocument()
  })

  test.each([
    { target: '/u/2/doc?mode=open&volumeId=V&linkId=L', screen: 'boot-screen' },
    { target: 'https://docs.proton.me/new?parentLinkId=P', screen: 'boot-screen' },
    { target: '/u/2/doc2?mode=open&volumeId=V&linkId=L', screen: 'loader-page' },
    { target: '/u/2/new', screen: 'boot-screen' },
    { target: 'https://docs.proton.me/doc?mode=open&volumeId=V&linkId=L', screen: 'boot-screen' },
    { target: '/u/2/sheet?mode=open&volumeId=V&linkId=L', screen: 'loader-page' },
    { target: '/recents', screen: 'loader-page' },
  ])("on a fork's return to $target, the loader of the page it goes back to", ({ target, screen: expected }) => {
    sessionStorage.setItem('fSTATE', JSON.stringify({ url: target }))

    render(<BootLoader location={forkReturn('STATE')} />)

    expect(screen.queryByTestId('boot-screen') !== null).toBe(expected === 'boot-screen')
    expect(screen.queryByText('Loader page') !== null).toBe(expected === 'loader-page')
    // Read only: the fork's consumer still finds its state
    expect(sessionStorage.getItem('fSTATE')).toBe(JSON.stringify({ url: target }))
  })

  test("on a fork's return with no saved state, goes by the path, the fork's", () => {
    render(<BootLoader location={forkReturn('UNKNOWN')} />)

    expect(screen.getByText('Loader page')).toBeInTheDocument()
  })
})

// app.ejs's curtain script runs before the app, so it reads a fork's return on its own: on the same pages it must
// show the curtain where BootLoader shows doc2's boot screen, and only there
describe("the boot curtain script, on a fork's return", () => {
  const script = readFileSync(join(__dirname, '../../../../../public/assets/doc2-boot.js'), 'utf8')
  const KEY = 'AAECAwQFBgcICQoLDA0ODw'

  afterEach(() => {
    sessionStorage.clear()
    document.documentElement.className = ''
  })

  test.each<{ case: string; hash: Record<string, string>; saved?: object; shown: boolean }>([
    {
      case: 'a saved state going to /doc2, gone',
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: '/doc2?mode=open&volumeId=V&linkId=L' },
      shown: false,
    },
    {
      case: 'a saved state going to /u/2/doc, absolute',
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: 'https://docs.proton.me/u/2/doc?mode=open' },
      shown: true,
    },
    {
      case: "a saved state's returnUrl",
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: '/recents', returnUrl: '/doc' },
      shown: true,
    },
    {
      case: 'a returnUrl parameter',
      hash: { selector: 'S', state: 'NONE', sk: KEY, returnUrl: encodeURIComponent('/u/1/doc?mode=open') },
      saved: undefined,
      shown: true,
    },
    {
      case: 'a saved state going to /u/1/new',
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: '/u/1/new' },
      shown: true,
    },
    {
      case: 'a saved state going to /new',
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: '/new' },
      shown: true,
    },
    {
      case: 'a saved state going to /doc',
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: '/doc?mode=open' },
      shown: true,
    },
    {
      case: 'a saved state going to /sheet',
      hash: { selector: 'S', state: 'STATE', sk: KEY },
      saved: { url: '/sheet?mode=open' },
      shown: false,
    },
    { case: 'no saved state', hash: { selector: 'S', state: 'NONE', sk: KEY }, saved: undefined, shown: false },
    { case: 'no selector', hash: { state: 'STATE', sk: KEY }, saved: { url: '/doc' }, shown: false },
    { case: 'no key', hash: { selector: 'S', state: 'STATE' }, saved: { url: '/doc' }, shown: false },
    {
      case: 'a key that is no base64url',
      hash: { selector: 'S', state: 'STATE', sk: 'not a key!' },
      saved: { url: '/doc' },
      shown: false,
    },
  ])('with $case: shown $shown, as BootLoader', ({ hash, saved, shown }) => {
    if (saved) {
      sessionStorage.setItem('fSTATE', JSON.stringify(saved))
    }
    const location = { pathname: '/login', search: '', hash: `#${new URLSearchParams(hash)}` }
    setLocation(`https://docs.proton.me/login${location.hash}`)

    runInNewContext(script, { window, document, URLSearchParams, URL })
    render(<BootLoader location={location} />)

    expect(document.documentElement.classList.contains('doc2-boot')).toBe(shown)
    expect(screen.queryByTestId('boot-screen') !== null).toBe(shown)
  })
})
