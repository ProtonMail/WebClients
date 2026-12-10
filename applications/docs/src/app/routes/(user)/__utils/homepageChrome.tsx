import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

import type {
  HomepageAppsDropdownComponentProps,
  HomepageHeaderActionsComponentProps,
  HomepageUserDropdownComponentProps,
} from '~/homepage'

/**
 * The account's chrome that `HomepageShell` puts around the homepage: Proton's (top banners, apps and user dropdowns,
 * header actions, drawer), which read the bootstrap's Redux store.
 */
export type HomepageChrome = {
  topBanners: () => ReactNode
  appsDropdown: (props: HomepageAppsDropdownComponentProps) => ReactNode
  userDropdown: (props: HomepageUserDropdownComponentProps) => ReactNode
  headerActions: (props: HomepageHeaderActionsComponentProps) => ReactNode
  drawerApp: () => ReactNode
}

const HomepageChromeContext = createContext<HomepageChrome | undefined>(undefined)

/** Undefined without a provider: `HomepageShell` then uses Proton's chrome, as the bootstrap has the store it reads */
export function useHomepageChrome() {
  return useContext(HomepageChromeContext)
}

export type HomepageChromeProviderProps = {
  chrome: HomepageChrome
  children: ReactNode
}

/** The chrome `HomepageShell` uses instead of Proton's, where there's no Redux store, such as the lean bootstrap's stubs */
export function HomepageChromeProvider({ chrome, children }: HomepageChromeProviderProps) {
  return <HomepageChromeContext.Provider value={chrome}>{children}</HomepageChromeContext.Provider>
}
