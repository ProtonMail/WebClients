import type { DocumentType } from '@proton/docs-shared/BasicTypes'
// The edge build: app.ejs's compilation targets the web, where `react-dom/server` is React 19's browser build, which
// opens a MessageChannel on load that keeps webpack from ever exiting
import { renderToStaticMarkup } from 'react-dom/server.edge'

import { LOADING_SCREEN_TYPES, LoadingScreenView } from './LoadingScreenView'

/**
 * app.ejs's static boot screens, rendered by the build from the Loading Screen's view, one per document type it
 * shows, so a new type gets its own: app.ejs requires this module, so the template's compilation bundles it with the
 * app's loaders and runs it at build time. `public/assets/doc2-boot.js` shows the one the accepted-invite marker names, at
 * "Opening document…", in place of the boot curtain. Each is `hidden`, and only `style`'s rules, for its type, show it.
 */
export function renderDoc2BootScreens(): { markup: string; style: string } {
  return {
    markup: LOADING_SCREEN_TYPES.map(
      (type) => `<div hidden id="doc2-boot-${type}" aria-hidden="true">${renderBootScreen(type)}</div>`,
    ).join(''),
    style: LOADING_SCREEN_TYPES.map(
      (type) =>
        `html.doc2-boot[data-doc2-boot-type="${type}"] #doc2-boot-curtain{display:none}` +
        `html.doc2-boot[data-doc2-boot-type="${type}"] #doc2-boot-${type}{display:block}`,
    ).join(''),
  }
}

/** A type's Loading Screen at the private open's first stage, its SVG ids prefixed so they never clash with the app's */
export function renderBootScreen(type: DocumentType): string {
  return renderToStaticMarkup(<LoadingScreenView status="opening" documentType={type} />, {
    identifierPrefix: `doc2boot-${type}-`,
  })
}
