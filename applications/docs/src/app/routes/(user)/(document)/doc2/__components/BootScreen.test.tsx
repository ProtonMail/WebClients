import { render, screen } from '@testing-library/react'
import { readFileSync } from 'fs'
import { join } from 'path'
import { runInNewContext } from 'vm'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { ConfigContext } from '@proton/app-context/configContext'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'

import { setLocation } from '@proton/vitest-config/setLocation'

import { syncAnimationsToClock } from '../__utils/animationClock'
import { markInviteAccepted, peekAcceptedInviteType } from '../__utils/invitations'
import { stubAnimations } from '../__utils/stubAnimations'
import { BootScreen, PrivateBootScreen } from './BootScreen'
import { renderBootScreen, renderDoc2BootScreens } from './bootScreens'
import { LOADING_SCREEN_TYPES, LoadingScreen } from './LoadingScreen'

const template = readFileSync(join(__dirname, '../../../../../../app.ejs'), 'utf8')

function withConfig(children: ReactNode) {
  return <ConfigContext.Provider value={{ APP_NAME: 'proton-docs' } as ProtonConfig}>{children}</ConfigContext.Provider>
}

describe('BootScreen', () => {
  test("is the shared loader page, saying nothing, naming no product, not even the app's", () => {
    const { container } = render(withConfig(<BootScreen />))
    const status = container.querySelector('.loader-page p')!

    expect(container.querySelector('.loader-page [data-proton-loader]')).toBeInTheDocument()
    // The line stays, at its height: a no-break space, then the dots, unseen, whose Loading is still read out
    expect(status.firstChild!.textContent).toBe('\u00A0')
    expect(status.textContent).toBe('\u00A0Loading')
    expect(screen.getByTestId('boot-screen')).toHaveClass('[&_.ellipsis-loader]:opacity-0', 'h-full')
    expect(container).not.toHaveTextContent(/Proton (Docs|Sheets)|Initializing/)
    expect(screen.queryByTestId('loading-screen')).not.toBeInTheDocument()
  })
})

// The app can't render before it runs, so app.ejs holds a static copy of the boot screen, its SVG ids prefixed so they
// never clash with the live one's: the two must stay the same, so the app's first render replaces it unseen
describe("app.ejs's boot curtain", () => {
  const curtain = template.match(/<div hidden class="([^"]*)" id="doc2-boot-curtain" aria-hidden="true">(.*)<\/div>\n/)

  test('is a hidden, fixed, full-viewport copy of the boot screen, its ids prefixed', () => {
    expect(curtain).not.toBeNull()
    const [, className, markup] = curtain!
    expect(className.split(' ')).toEqual(['ui-standard', 'bg-norm', 'fixed', 'inset-0', 'z-[899]'])
    expect(markup.replaceAll('doc2boot-', '')).toBe(renderToStaticMarkup(withConfig(<BootScreen />)))
    expect(markup.match(/ id="([^"]*)"/g)!.every((id) => id.startsWith(' id="doc2boot-'))).toBe(true)
  })

  test('names no product', () => {
    expect(curtain![2]).not.toMatch(/Proton (Docs|Sheets)/)
  })
})

const NODE_META = { volumeId: 'VOLUME', linkId: 'LINK' }
const SEARCH = '?mode=open&volumeId=VOLUME&linkId=LINK'

describe('PrivateBootScreen', () => {
  afterEach(() => sessionStorage.clear())

  test.each(LOADING_SCREEN_TYPES)(
    'after a public link accepted an invite to a %s and redirected here, is its Loading Screen at Opening document',
    (type) => {
      markInviteAccepted(NODE_META, type)
      render(withConfig(<PrivateBootScreen search={SEARCH} />))

      expect(screen.getByRole('status')).toHaveTextContent('Opening document…')
      expect(screen.getByTestId(`loading-screen-icon-${type}`)).toBeInTheDocument()
      // Read, not taken: the Loader's run takes it
      expect(peekAcceptedInviteType(SEARCH)).toBe(type)
    },
  )

  test.each([
    { case: 'no marker', mark: () => {} },
    {
      case: "another document's marker",
      mark: () => markInviteAccepted({ volumeId: 'VOLUME', linkId: 'OTHER' }, 'doc'),
    },
    { case: 'a type it has no Loading Screen for', mark: () => markInviteAccepted(NODE_META, 'slides') },
  ])('with $case, is the boot screen', ({ mark }) => {
    mark()
    render(withConfig(<PrivateBootScreen search={SEARCH} />))

    expect(screen.getByTestId('boot-screen')).toBeInTheDocument()
    expect(screen.queryByTestId('loading-screen')).not.toBeInTheDocument()
  })
})

// The build renders app.ejs's static Loading Screens from the Loading Screen, one per type: each must be what the
// app's first render paints in its place, so the swap is unseen
describe("the build's static Loading Screens", () => {
  const { markup, style } = renderDoc2BootScreens()
  /** Ids and their references: the static copy's are prefixed, React's own differ by render */
  const withoutIds = (html: string) =>
    html.replace(/(id|mask|clip-path|fill|href)="(url\(#)?[^"]*"/g, (_match, name: string) => `${name}=""`)

  test.each(LOADING_SCREEN_TYPES)(
    "hold the %s's Loading Screen at Opening document, hidden, as the app renders it",
    (type) => {
      expect(markup).toContain(`<div hidden id="doc2-boot-${type}" aria-hidden="true">${renderBootScreen(type)}</div>`)
      markInviteAccepted(NODE_META, type)
      expect(withoutIds(renderBootScreen(type))).toBe(
        withoutIds(renderToStaticMarkup(withConfig(<PrivateBootScreen search={SEARCH} />))),
      )
      expect(withoutIds(renderBootScreen(type))).toBe(
        withoutIds(renderToStaticMarkup(<LoadingScreen status="opening" documentType={type} />)),
      )
      sessionStorage.clear()
    },
  )

  test("go with the curtain at the app's first render: index.tsx removes every element whose id starts doc2-boot-", () => {
    const wrappers = [...markup.matchAll(/<div hidden id="([^"]*)" aria-hidden="true">/g)].map(([, id]) => id)
    // Their SVGs' ids are doc2boot-, without the dash: only the screens themselves match
    const matched = [...markup.matchAll(/ id="(doc2-boot-[^"]*)"/g)].map(([, id]) => id)

    expect(wrappers).toEqual(LOADING_SCREEN_TYPES.map((type) => `doc2-boot-${type}`))
    expect(matched).toEqual(wrappers)
  })

  test('show each only for its type, in place of the boot curtain', () => {
    for (const type of LOADING_SCREEN_TYPES) {
      expect(style).toContain(`html.doc2-boot[data-doc2-boot-type="${type}"] #doc2-boot-curtain{display:none}`)
      expect(style).toContain(`html.doc2-boot[data-doc2-boot-type="${type}"] #doc2-boot-${type}{display:block}`)
    }
  })

  test("are in app.ejs as the build's output, after the boot curtain", () => {
    expect(template).toContain(
      "require('./app/routes/(user)/(document)/doc2/__components/bootScreens.tsx').renderDoc2BootScreens()",
    )
    expect(template).toMatch(/id="doc2-boot-curtain"[^\n]*\n\s*<%= doc2BootScreens\.markup %>/)
    expect(template).toContain('<%= doc2BootScreens.style %>')
  })
})

// doc2-boot.js runs before the app, so it reads the marker on its own: it must pick the same type as the app's boot screens
describe("the boot curtain script's reading of the accepted-invite marker", () => {
  const script = readFileSync(join(__dirname, '../../../../../../../public/assets/doc2-boot.js'), 'utf8')

  afterEach(() => {
    sessionStorage.clear()
    document.documentElement.className = ''
    document.documentElement.removeAttribute('data-doc2-boot-type')
  })

  test.each([
    { case: 'no marker', path: `/u/1/doc${SEARCH}`, marker: undefined, type: null },
    {
      case: "the URL's document's",
      path: `/u/1/doc${SEARCH}`,
      marker: { node: 'VOLUME/LINK', type: 'doc' },
      type: 'doc',
    },
    { case: 'a sheet', path: `/doc${SEARCH}`, marker: { node: 'VOLUME/LINK', type: 'sheet' }, type: 'sheet' },
    {
      case: "another document's",
      path: `/u/1/doc${SEARCH}`,
      marker: { node: 'VOLUME/OTHER', type: 'doc' },
      type: null,
    },
    { case: 'an unreadable one', path: `/u/1/doc${SEARCH}`, marker: 'VOLUME/LINK', type: null },
    {
      case: "one off a document's page",
      path: `/u/1/sheet${SEARCH}`,
      marker: { node: 'VOLUME/LINK', type: 'doc' },
      type: null,
    },
  ])('with $case, marks $type', ({ path, marker, type }) => {
    if (marker !== undefined) {
      sessionStorage.setItem('doc2-invite-accepted', typeof marker === 'string' ? marker : JSON.stringify(marker))
    }
    setLocation(`https://docs.proton.me${path}`)

    runInNewContext(script, { window, document, URLSearchParams, URL })

    expect(document.documentElement.getAttribute('data-doc2-boot-type')).toBe(type)
    if (!path.includes('/sheet')) {
      expect(peekAcceptedInviteType(new URL(`https://docs.proton.me${path}`).search) ?? null).toBe(type)
    }
  })

  // A new document's URL names no document, so a marker left in the tab names none of it: the plain curtain
  test.each(['/new', '/u/1/new', '/new/', '/u/1/new?parentLinkId=LINK'])(
    "on %s, a new document's page, shows the boot curtain as on /doc, and no type, even with a marker left",
    (path) => {
      sessionStorage.setItem('doc2-invite-accepted', JSON.stringify({ node: 'VOLUME/LINK', type: 'doc' }))
      setLocation(`https://docs.proton.me${path}`)

      runInNewContext(script, { window, document, URLSearchParams, URL })

      expect(document.documentElement.classList.contains('doc2-boot')).toBe(true)
      expect(document.documentElement.getAttribute('data-doc2-boot-type')).toBeNull()
    },
  )

  test.each(['/sheet', '/u/1/sheet', '/recents', '/doc2', '/u/1/new2'])('on %s, shows nothing', (path) => {
    setLocation(`https://docs.proton.me${path}`)

    runInNewContext(script, { window, document, URLSearchParams, URL })

    expect(document.documentElement.classList.contains('doc2-boot')).toBe(false)
  })
})

// doc2-boot.js syncs the static screen's bar before the app runs: it must give the same delays as the app's own bar,
// so the app's, mounted later, goes on where the static one is
describe("the boot curtain script's loading bar", () => {
  const script = readFileSync(join(__dirname, '../../../../../../../public/assets/doc2-boot.js'), 'utf8')
  const BAR =
    '<div role="progressbar"><div class="animate-loading-bar-move"><div class="animate-loading-bar-stretch"></div></div></div>'

  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    document.body.innerHTML = ''
    document.documentElement.className = ''
    document.documentElement.removeAttribute('data-doc2-boot-type')
  })

  function runScript(now: number) {
    const frames: (() => void)[] = []
    const windowProxy = Object.assign(Object.create(window), {
      requestAnimationFrame: (callback: () => void) => frames.push(callback),
    })
    runInNewContext(script, { window: windowProxy, document, URLSearchParams, URL, Map, Date: { now: () => now } })
    return frames
  }

  test("delays the shown screen's bar as the app's LoadingBar would at the same time, before the first paint", () => {
    stubAnimations({
      'animate-loading-bar-move': [{ duration: 1400, direction: 'alternate' }],
      'animate-loading-bar-stretch': [{ duration: 1400, direction: 'alternate' }],
    })
    document.body.innerHTML = `<div id="doc2-boot-doc">${BAR}</div>`
    const app = document.createElement('div')
    app.innerHTML = BAR
    setLocation(`https://docs.proton.me/u/1/doc${SEARCH}`)

    const frames = runScript(12_345)
    frames.shift()!()
    syncAnimationsToClock(app.firstElementChild!, 12_345)

    const delays = (root: ParentNode) =>
      [...root.querySelectorAll<HTMLElement>('[class*="animate-loading-bar"]')].map((bar) => bar.style.animationDelay)
    expect(delays(document.body)).toEqual(['-1145ms', '-1145ms'])
    expect(delays(document.body)).toEqual(delays(app))
    expect(frames).toHaveLength(0)
  })

  test('looks again on the next frame while the page is still parsing and no bar runs yet, then stops', () => {
    stubAnimations({})
    setLocation(`https://docs.proton.me/u/1/doc${SEARCH}`)
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')

    const frames = runScript(1_000)
    frames.shift()!()
    expect(frames).toHaveLength(1)

    readyState.mockReturnValue('interactive')
    frames.shift()!()
    expect(frames).toHaveLength(0)
  })

  test("off a text document's page, never looks", () => {
    setLocation('https://docs.proton.me/u/1/sheet')

    expect(runScript(1_000)).toHaveLength(0)
  })
})
