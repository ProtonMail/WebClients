import GlobalLoader from '@proton/components/components/globalLoader/GlobalLoader'
import GlobalLoaderProvider from '@proton/components/components/globalLoader/GlobalLoaderProvider'
import LocationErrorBoundary from '@proton/components/containers/app/LocationErrorBoundary'
import { Suspense, lazy } from 'react'
import { Routes, Route, useSearchParams, Navigate, useLocation } from 'react-router-dom-v5-compat'

import { ApplicationProvider } from '~/utils/application-context'
import { DocsNotificationsProvider } from '../__utils/notifications-context'
import {
  DOCUMENT_EDITOR_PATH,
  DOCUMENT_ENGINE_PATHS,
  SHEET_EDITOR_PATH,
  DocsUrlContextProvider,
} from '~/utils/docs-url-bar'
import { useEngine, useSheetEngine } from '~/utils/engine'
import { useInitializeApplication } from './useInitializeApplication'
import { useCoreEventSubscription } from '~/drive-sdk/core-event-subscriber'
import OpenTracer from '@proton/docs-shared/Tracer/Module'
import { HOMEPAGE_PATHS, HOMEPAGE_RECENTS_PATH } from '../__utils/homepage-paths'
import { useHomepageChrome } from '../__utils/homepageChrome'
import { PrivateBootScreen } from '../(document)/doc2/__components/BootScreen'
import { EngineFallbackBoundary } from '../(document)/doc2/__components/EngineFallbackBoundary'

// container
// ---------

/**
 * The main container for the user app.
 */
export function AppContainer() {
  return (
    <GlobalLoaderProvider>
      <GlobalLoader />
      <LocationErrorBoundary>
        <DocsUrlContextProvider>
          <Content />
        </DocsUrlContextProvider>
      </LocationErrorBoundary>
    </GlobalLoaderProvider>
  )
}

// content
// -------

function Content() {
  const application = useInitializeApplication()
  useCoreEventSubscription()
  return (
    <ApplicationProvider application={application}>
      <DocsNotificationsProvider>
        <AppRoutes />
      </DocsNotificationsProvider>
    </ApplicationProvider>
  )
}

// routes
// ------

const DocumentPage = lazy(() => import('../(document)/doc/page'))
const DocumentPageV2 = lazy(() => import('../(document)/doc2/page'))
const HomepagePage = lazy(() => import('../(homepage)/recents/page'))

export function AppRoutes() {
  const sheetPage = <SheetEnginePage />

  const documentPage = <DocumentEnginePage />

  const homepagePage = (
    <Suspense>
      <HomepagePage />
    </Suspense>
  )

  return (
    <Routes>
      {/* spreadsheet: the engine the load picks, v0 until v1 opens sheets */}
      <Route path={SHEET_EDITOR_PATH} element={sheetPage} />
      {/* text document: the engine the load picks, v0 or v1 (doc2) */}
      {DOCUMENT_ENGINE_PATHS.map((path) => (
        <Route key={path} path={path} element={documentPage} />
      ))}
      {/* homepage */}
      {HOMEPAGE_PATHS.map((path) => (
        <Route key={path} path={path} element={homepagePage} />
      ))}
      {/* catch-all redirect: ?mode=open -> document, else -> homepage */}
      <Route path="*" element={<WildcardRoute />} />
    </Routes>
  )
}

/**
 * A text document's page, on the engine the load picks once the flags are ready or have failed: v0, the legacy page, or
 * v1, doc2's. Picked once per load, so a flag that changes later never unmounts it, and nothing redirects from one
 * engine to the other.
 */
export function DocumentEnginePage() {
  const { search } = useLocation()
  const choice = useEngine({ search })
  // The lean bootstrap's stubs: v0 doesn't run on it, whatever the flag, override or fallback pin say
  const isLean = Boolean(useHomepageChrome())

  if (!choice && !isLean) {
    return <PrivateBootScreen />
  }

  if (isLean || choice?.engine === 'v1') {
    return (
      <EngineFallbackBoundary visibility="private">
        <Suspense fallback={<PrivateBootScreen />}>
          <DocumentPageV2 />
        </Suspense>
      </EngineFallbackBoundary>
    )
  }

  return (
    <Suspense fallback={<PrivateBootScreen />}>
      <DocumentPage />
    </Suspense>
  )
}

/** v0's page only, until v1 opens sheets (R-655) adds its branch */
export function SheetEnginePage() {
  const choice = useSheetEngine()

  if (!choice) {
    return <PrivateBootScreen />
  }

  return (
    <Suspense>
      <DocumentPage />
    </Suspense>
  )
}

function WildcardRoute() {
  const [searchParams] = useSearchParams()

  const isOpenDocumentLink = searchParams.get('mode')?.includes('open')

  if (!isOpenDocumentLink) {
    void OpenTracer.trace('boot_wildcard_route_navigate_to_homepage')
    return <Navigate to={HOMEPAGE_RECENTS_PATH} replace />
  }

  void OpenTracer.trace('boot_wildcard_route_navigate_to_document_editor')
  return <Navigate to={{ pathname: DOCUMENT_EDITOR_PATH, search: searchParams.toString() }} replace />
}
