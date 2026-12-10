import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary'
import ProtonApp from '@proton/components/containers/app/ProtonApp'
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage'
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage'
import useEffectOnce from '@proton/hooks/useEffectOnce'
import { stripLocalBasenameFromPathname } from '@proton/shared/lib/authentication/pathnameHelper'
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error'
import type { UnleashClient } from '@proton/unleash/UnleashClient'
import { UnleashFlagProviderWithToolbar } from '@proton/unleash/UnleashFlagProviderWithToolbar'
import noop from '@proton/utils/noop'
import type { FunctionComponent } from 'react'
import { useState } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { CompatRouter } from 'react-router-dom-v5-compat'

import config from '~/config'
import { DOCUMENT_ENGINE_PATHS, SHEET_EDITOR_PATH } from '~/utils/docs-url-bar'
import { type DocsSession, DocsSessionProvider } from '~/session/docsSession'
import { type HomepageChrome, HomepageChromeProvider } from '../__utils/homepageChrome'
import { leanBootstrapApp } from '../__utils/leanBootstrap'
import { BootLoader } from './BootLoader'

/**
 * The app's code, loaded while the lean bootstrap signs in, as `bootstrapApp` loads it (`getAppContainer`), so this
 * chunk stays small and the bootstrap starts at once. Not with `lazy`: React holds back revealing what suspended (about
 * 300 ms), which would delay the app
 */
const loadAppContainer = () => import('./AppContainer').then(({ AppContainer }) => AppContainer)

/**
 * The user app on the lean bootstrap (`leanBootstrapApp`) instead of `BootstrappedContainer`: the app's routes under
 * `/u/<localId>`, with the lean bootstrap's `DocsSession`. For local development only, switched on by hand in
 * `page.tsx`.
 *
 * The account's chrome reads the bootstrap's Redux store, so the homepage gets stubs that render nothing instead
 * (`leanHomepageChrome`). Not working here: v0, and what reads `@proton/drive`'s own Drive client instead of the
 * app's `getDrive()`, such as docs-core and the move modal.
 */
export function LeanBootstrappedContainer() {
  const [state, setState] = useState<LeanBootstrapState>({})

  useEffectOnce(() => {
    // The homepage's page loads while the bootstrap runs too, when that's where the page opens; the app's lazy import
    // then finds it loaded
    if (opensHomepage(window.location.pathname)) {
      import('../(homepage)/recents/page').catch(noop)
    }
    Promise.all([leanBootstrapApp({ config }), loadAppContainer()]).then(
      ([{ session, unleashClient }, AppContainer]) => setState({ session, unleashClient, AppContainer }),
      (error: unknown) => setState({ error: getNonEmptyErrorMessage(error) }),
    )
  })

  return <ProtonApp config={config}>{renderState(state)}</ProtonApp>
}

type LeanBootstrapState = {
  session?: DocsSession
  unleashClient?: UnleashClient
  AppContainer?: FunctionComponent
  error?: string
}

const empty = () => null

const leanHomepageChrome: HomepageChrome = {
  topBanners: empty,
  appsDropdown: empty,
  userDropdown: empty,
  headerActions: empty,
  drawerApp: empty,
}

// Anything but a document or sheet: `AppRoutes` sends the rest to the homepage
function opensHomepage(pathname: string) {
  const path = stripLocalBasenameFromPathname(pathname)
  return ![SHEET_EDITOR_PATH, ...DOCUMENT_ENGINE_PATHS].some((page) => path === page || path.startsWith(`${page}/`))
}

function renderState({ session, unleashClient, AppContainer, error }: LeanBootstrapState) {
  if (error) {
    return <StandardLoadErrorPage errorMessage={error} />
  }
  if (!session || !unleashClient || !AppContainer) {
    return <BootLoader />
  }
  return (
    <DocsSessionProvider session={session}>
      <UnleashFlagProviderWithToolbar unleashClient={unleashClient}>
        <BrowserRouter basename={`/u/${session.localId}`}>
          <CompatRouter>
            <ErrorBoundary big component={<StandardErrorPage big />}>
              <HomepageChromeProvider chrome={leanHomepageChrome}>
                <AppContainer />
              </HomepageChromeProvider>
            </ErrorBoundary>
          </CompatRouter>
        </BrowserRouter>
      </UnleashFlagProviderWithToolbar>
    </DocsSessionProvider>
  )
}
