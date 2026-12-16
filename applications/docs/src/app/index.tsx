import { createRoot } from 'react-dom/client'
import '@proton/polyfill'

import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage'

import UserApp from './routes/(user)/page'
import { isSheetPath } from './routes/(user)/(document)/doc2/__utils/documentPaths'
import { preventIosFocusZoom } from './utils/iosFocusZoom'

// Import this before ./style so that style takes precedence
import './tailwind.scss'
// Before Proton's styles too: Proton's responsive utilities (`hidden md:flex`) need theirs to come last.
import '~/homepage/tailwind.scss'
// The same styles from @proton-docs/homepage, for DocsHomepageModule. Loaded either way, in the same place: they
// match only inside the package's HomepageStyleScope, so they leave the local homepage alone.
import '@proton-docs/homepage/style.css'
import './app.scss'

preventIosFocusZoom()

const { searchParams, pathname } = new URL(window.location.href)
const mode = searchParams.get('mode') || ''
const isPublicApp = ['open-url', 'open-url-download'].includes(mode)
// A public link to a text document, and Drive's Download of one, goes to doc2's public app, which picks the load's
// engine and hands over to the public app on v0. A spreadsheet's, on /sheet, stays on the public app.
const isDoc2PublicApp = isPublicApp && !isSheetPath(pathname)

const container = document.querySelector('.app-root')!
const root = createRoot(container)

// app.ejs's doc2 boot screens, painted on a text document's page before any script, the curtain or a document type's
// Loading Screen: they go as the app first puts something on the page, the screen they copy, in the same place, in the
// same frame. All of them, as the shown one is any.
const bootScreens = document.querySelectorAll('[id^="doc2-boot-"]')
if (bootScreens.length > 0) {
  const observer = new MutationObserver(() => {
    bootScreens.forEach((bootScreen) => bootScreen.remove())
    observer.disconnect()
  })
  observer.observe(container, { childList: true, subtree: true })
}

async function renderApp() {
  if (isDoc2PublicApp) {
    const { default: PublicAppV2 } = await import('./routes/(user)/(document)/doc2/publicApp')
    return <PublicAppV2 />
  }
  if (isPublicApp) {
    const { default: PublicApp } = await import('./routes/(public)/page')
    return <PublicApp />
  }
  return <UserApp />
}

// eslint-disable-next-line no-console
console.log(`Rendering ${isPublicApp ? 'public' : 'user'} app`)
// A public app's chunk that fails to load (offline, or deploy skew) gives the refresh page, not the boot screen for good
void renderApp().then(
  (app) => root.render(app),
  (error: unknown) => {
    console.error(error)
    // app.ejs's static loader covers the page until the account's bootstrap removes it, which never ran here
    document.querySelector('.app-root-loader')?.remove()
    root.render(<StandardLoadErrorPage />)
  },
)
