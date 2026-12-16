import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

import type {
  HomepageAppsDropdownComponentProps,
  HomepageHeaderActionsComponentProps,
  HomepageUserDropdownComponentProps,
} from '~/homepage'

/**
 * The account's chrome that `HomepageShell` puts around the homepage: Proton's (top banners, apps and user dropdowns,
 * header actions, drawer), which read the bootstrap's Redux store. doc2's `DocumentShell` and `DocumentHeaderV2` use
 * its top banners and drawer, and leave out their user dropdown, when one is provided.
 */
export type HomepageChrome = {
  topBanners: () => ReactNode
  appsDropdown: (props: HomepageAppsDropdownComponentProps) => ReactNode
  userDropdown: (props: HomepageUserDropdownComponentProps) => ReactNode
  headerActions: (props: HomepageHeaderActionsComponentProps) => ReactNode
  drawerApp: () => ReactNode
}

const HomepageChromeContext = createContext<HomepageChrome | undefined>(undefined)

/**
 * Undefined without a provider: `HomepageShell` and doc2's page then use Proton's chrome, as the bootstrap has the store
 * it reads. Provided only by the lean bootstrap, so `DocumentEnginePage` also reads it to always open documents on v1.
 */
export function useHomepageChrome() {
  return useContext(HomepageChromeContext)
}

export type HomepageChromeProviderProps = {
  chrome: HomepageChrome
  children: ReactNode
}

/** The chrome `HomepageShell` and doc2's page use instead of Proton's, where there's no Redux store, such as the lean bootstrap's stubs */
export function HomepageChromeProvider({ chrome, children }: HomepageChromeProviderProps) {
  return <HomepageChromeContext.Provider value={chrome}>{children}</HomepageChromeContext.Provider>
}
