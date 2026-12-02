import { createRoot } from 'react-dom/client'
import '@proton/polyfill'

import UserApp from './routes/(user)/page'
import PublicApp from './routes/(public)/page'
import PublicAppV2 from './routes/(user)/(document)/doc2/publicApp'
import { isDoc2Path } from './routes/(user)/(document)/doc2/__utils/isDoc2Path'

// Import this before ./style so that style takes precedence
import './tailwind.scss'
// Before Proton's styles too: Proton's responsive utilities (`hidden md:flex`) need theirs to come last.
import '~/homepage/tailwind.scss'
// The same styles from @proton-docs/homepage, for DocsHomepageModule. Loaded either way, in the same place: they
// match only inside the package's HomepageStyleScope, so they leave the local homepage alone.
import '@proton-docs/homepage/style.css'
import './app.scss'

const { searchParams, pathname } = new URL(window.location.href)
const mode = searchParams.get('mode') || ''
const isPublicApp = ['open-url', 'open-url-download'].includes(mode)
// doc2 takes a public link, and Drive's Download of one, on its own path, and hands over to the public app while it is off
const isDoc2PublicApp = isPublicApp && isDoc2Path(pathname)

const container = document.querySelector('.app-root')!
const root = createRoot(container)

// app.ejs's doc2 boot screens, painted on a doc2 page before any script, the curtain or a document type's Loading
// Screen: they go as the app first puts something on the page, the screen they copy, in the same place, in the same
// frame. All of them, as the shown one is any.
const bootScreens = document.querySelectorAll('[id^="doc2-boot-"]')
if (bootScreens.length > 0) {
  const observer = new MutationObserver(() => {
    bootScreens.forEach((bootScreen) => bootScreen.remove())
    observer.disconnect()
  })
  observer.observe(container, { childList: true, subtree: true })
}

function renderApp() {
  if (isDoc2PublicApp) {
    return <PublicAppV2 />
  }
  return isPublicApp ? <PublicApp /> : <UserApp />
}

// eslint-disable-next-line no-console
console.log(`Rendering ${isPublicApp ? 'public' : 'user'} app`)
root.render(renderApp())
