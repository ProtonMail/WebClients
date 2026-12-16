import type { CreateNotificationOptions } from '@proton/app-context/notifications/interfaces'
import type { NotificationsContextValue } from '@proton/app-context/notifications/notificationsContext'
import { NotificationsContext } from '@proton/app-context/notifications/notificationsContext'
import ApiProvider from '@proton/components/containers/api/ApiProvider'
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary'
import ProtonApp from '@proton/components/containers/app/ProtonApp'
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage'
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage'
import StandardPrivateApp from '@proton/components/containers/app/StandardPrivateApp'
import AuthenticationProvider from '@proton/components/containers/authentication/Provider'
import EventManagerProvider from '@proton/components/containers/eventManager/EventManagerProvider'
import ThemeProvider, { useTheme } from '@proton/theme/ThemeProvider'
import { ThemeInjector as LightOrDarkThemeInjector } from '@proton/components/containers/themes/ThemeInjector'
import { DrawerProvider } from '@proton/components/hooks/drawer/useDrawer'
import type { FunctionComponent, ReactNode } from 'react'
import { useContext, useState } from 'react'
import { Router } from 'react-router-dom'
import { CompatRouter } from 'react-router-dom-v5-compat'

import { UnleashFlagProviderWithToolbar } from '@proton/unleash/UnleashFlagProviderWithToolbar'

import useEffectOnce from '@proton/hooks/useEffectOnce'
import metrics from '@proton/metrics/metricsInstance'
import { ProtonStoreProvider } from '@proton/redux-shared-store/sharedProvider'
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error'
import type { UserModel } from '@proton/shared/lib/interfaces/User'
import { DRAWER_VISIBILITY } from '@proton/shared/lib/interfaces/UserSettings'

import OpenTracer from '@proton/docs-shared/Tracer/Module'
import type { APP_NAMES } from '@proton/shared/lib/constants'
import { ThemeTypes } from '@proton/theme/constants'
import { PROTON_DEFAULT_THEME_SETTINGS } from '@proton/theme/themes'
import type { AvailabilityReport } from '@proton/utils/availability'
import { Availability, AvailabilityTypes } from '@proton/utils/availability'
import config from '~/config'
import type { DocsStore } from '~/redux-store/store'
import { extraThunkArguments } from '~/redux-store/thunk'
import { useSheetsFavicon } from '../../hooks/useSheetsFavicon'
import TracerLoader from '../../tracer/TracerLoader'
import { getPickedEngine } from '../../utils/engine'
import { useIsDarkThemeEnabled } from '../../utils/flags'
import { AccountDocumentThemeBase } from '../../utils/documentThemeBase'
import { bootstrapApp } from './__utils/bootstrap'
import { BootstrappedDocsSessionProvider } from '~/session/BootstrappedDocsSessionProvider'
import { BootLoader } from './__components/BootLoader'

/**
 * The entry point for the user (authenticated) application.
 */
export default function UserApp() {
  return <TracerLoader>{leanBootstrap ? <LeanBootstrappedContainerLoader /> : <BootstrappedContainer />}</TracerLoader>
}

// lean bootstrap
// --------------

/**
 * Whether the app signs in with the lean bootstrap (`__utils/leanBootstrap.ts`, on the account packages) instead of
 * `bootstrapApp`. For local development only, on either dev server (`pnpm start` or `pnpm start:lite`): to try it,
 * change it to true by hand in your editor, and never commit it as true. It signs in, renders the homepage and opens
 * documents on v1, without the account's chrome; v0 doesn't work on it, so sheets don't open.
 */
const leanBootstrap = false

/**
 * `__components/LeanBootstrappedContainer`, loaded only when leanBootstrap is true: production builds its chunk, but
 * never loads it. Not with `lazy`: React holds back
 * revealing what suspended (about 300 ms), which would delay the lean bootstrap's start
 */
function LeanBootstrappedContainerLoader() {
  const [Container, setContainer] = useState<FunctionComponent>()
  useEffectOnce(() => {
    import('./__components/LeanBootstrappedContainer').then(
      ({ LeanBootstrappedContainer }) => setContainer(() => LeanBootstrappedContainer),
      (error: unknown) => console.error(error),
    )
  })
  return Container ? <Container /> : null
}

function BootstrappedContainer() {
  const appState = useAppState()
  return (
    <ProtonApp config={config} ThemeProvider={DocsThemeProvider}>
      {(() => {
        const { error, MainContainer, store, initialUser, showDrawerSidebar } = appState
        void OpenTracer.trace('boot_bootstrap_success', { error: error?.message })

        if (error) {
          return <StandardLoadErrorPage errorMessage={error.message} />
        }

        const loader = <BootLoader />
        if (!MainContainer || !store || !initialUser) {
          return loader
        }

        return (
          <OuterContainer store={store} showDrawerSidebar={showDrawerSidebar}>
            {/* Normally, this will render AppContainer. Routing is handled by AppRoutes. */}
            <MainContainer />
          </OuterContainer>
        )
      })()}
    </ProtonApp>
  )
}

// app state
// ---------

type AppState = {
  initialUser?: UserModel
  store?: DocsStore
  MainContainer?: FunctionComponent
  error?: { message: string } | undefined
  showDrawerSidebar?: boolean
}

const DEFAULT_APP_STATE: AppState = {
  error: undefined,
  showDrawerSidebar: false,
}

function useAppState() {
  const [state, setState] = useState(DEFAULT_APP_STATE)

  useEffectOnce(() => {
    void OpenTracer.trace('boot_bootstrap_mount')
    void (async () => {
      try {
        /*
          Availability will report every 5 minutes the user status:
          - if an error occurred and was reported to Sentry
          - if an error occurred and was explicitly marked as an error
          - if an error occurred and was explicitly marked as critical
        */
        // Not state.initialUser: this closure only ever sees the first render's state, which has no user.
        let reportedUser: UserModel | undefined
        Availability.init((report: AvailabilityReport) => {
          metrics.docs_users_success_rate_total.increment({
            plan: reportedUser?.isFree ? 'free' : 'paid',
            critical: report[AvailabilityTypes.CRITICAL] ? 'true' : 'false',
            error: report[AvailabilityTypes.ERROR] ? 'true' : 'false',
            sentry: report[AvailabilityTypes.SENTRY] ? 'true' : 'false',
            engine: getPickedEngine()?.engine ?? 'v0',
          })
        })

        const { user, userSettings, MainContainer, store } = await bootstrapApp({
          config,
        })
        reportedUser = user

        setState({
          store,
          MainContainer,
          showDrawerSidebar: userSettings.HideSidePanel === DRAWER_VISIBILITY.SHOW,
          initialUser: user,
        })
      } catch (error: any) {
        setState({ error: { message: getNonEmptyErrorMessage(error) } })
      }
    })()
  })
  return state
}

// outer container
// ---------------

const HIDDEN_NOTIFICATIONS = [
  'Requested data does not exist or you do not have permission to access it',
  'Shared drive not found',
]

type OuterContainerProps = {
  store: DocsStore
  showDrawerSidebar?: boolean
  children: ReactNode
}

function OuterContainer({ store, showDrawerSidebar, children }: OuterContainerProps) {
  return (
    <ProtonStoreProvider store={store}>
      <CustomNotificationsHijack ignoredNotifications={HIDDEN_NOTIFICATIONS}>
        <AuthenticationProvider store={extraThunkArguments.authentication}>
          <UnleashFlagProviderWithToolbar unleashClient={extraThunkArguments.unleashClient}>
            <Router history={extraThunkArguments.history}>
              <CompatRouter>
                <RouterDependentContainer showDrawerSidebar={showDrawerSidebar}>{children}</RouterDependentContainer>
              </CompatRouter>
            </Router>
          </UnleashFlagProviderWithToolbar>
        </AuthenticationProvider>
      </CustomNotificationsHijack>
    </ProtonStoreProvider>
  )
}

function RouterDependentContainer({
  showDrawerSidebar,
  children,
}: {
  showDrawerSidebar?: boolean
  children: ReactNode
}) {
  useSheetsFavicon()

  return (
    <EventManagerProvider eventManager={extraThunkArguments.eventManager}>
      <ApiProvider api={extraThunkArguments.api}>
        {/* TODO: fix typo globally */}
        <DrawerProvider defaultShowDrawerSidebar={showDrawerSidebar}>
          <ErrorBoundary big component={<StandardErrorPage big />}>
            <DocsThemeInjector />
            <BootstrappedDocsSessionProvider>
              <AccountDocumentThemeBase>
                <StandardPrivateApp noThemeInjector>{children}</StandardPrivateApp>
              </AccountDocumentThemeBase>
            </BootstrappedDocsSessionProvider>
          </ErrorBoundary>
        </DrawerProvider>
      </ApiProvider>
    </EventManagerProvider>
  )
}

// theme provider
// --------------

type DocsThemeProviderProps = { children: ReactNode; appName: APP_NAMES }

function DocsThemeProvider({ children, appName }: DocsThemeProviderProps) {
  return (
    <ThemeProvider
      appName={appName}
      constrainedLightTheme={PROTON_DEFAULT_THEME_SETTINGS.LightTheme}
      constrainedDarkTheme={ThemeTypes.Carbon}
      initialThemeSetting={PROTON_DEFAULT_THEME_SETTINGS}
      persist={false}
    >
      {children}
    </ThemeProvider>
  )
}

function DocsThemeInjector() {
  return useIsDarkThemeEnabled() ? <LightOrDarkThemeInjector /> : <LightThemeOnlyInjector />
}

function LightThemeOnlyInjector() {
  const { setThemeSetting } = useTheme()

  useEffectOnce(() => {
    setThemeSetting(PROTON_DEFAULT_THEME_SETTINGS)
  })

  return null
}

// custom notifications hijack
// ---------------------------

type CustomNotificationsHijackProps = {
  ignoredNotifications: string[]
  children?: ReactNode
}

function CustomNotificationsHijack({ children, ignoredNotifications }: CustomNotificationsHijackProps) {
  const parentContext = useContext(NotificationsContext)

  const hijackedCreateNotification = (options: CreateNotificationOptions) => {
    if (options.text && typeof options.text === 'string' && ignoredNotifications.includes(options.text)) {
      /* createNotification has to return a number */
      return 42
    }
    return parentContext.createNotification(options)
  }

  const context: NotificationsContextValue = {
    ...parentContext,
    createNotification: hijackedCreateNotification,
  }

  return <NotificationsContext.Provider value={context}>{children}</NotificationsContext.Provider>
}
