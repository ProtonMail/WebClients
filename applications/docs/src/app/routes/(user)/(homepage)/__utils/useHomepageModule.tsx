import * as homepagePackage from '@proton-docs/homepage'
import { type ReactNode, createContext, useContext, useState } from 'react'

import * as localHomepage from '~/homepage'
import { useIsHomepagePackageEnabled } from '~/utils/flags'

type HomepageModule = typeof localHomepage

const HomepageModuleContext = createContext<HomepageModule | undefined>(undefined)

/**
 * The homepage module the page renders. Take every component and hook of one page from it, since each copy has its
 * own React contexts.
 */
export function useHomepageModule() {
  const value = useContext(HomepageModuleContext)
  if (!value) {
    throw new Error('Missing HomepageModuleProvider')
  }
  return value
}

export type HomepageModuleProviderProps = { children: ReactNode }

/**
 * Picks the published `@proton-docs/homepage` with `DocsHomepageModule`, else the local copy in app/homepage, once,
 * when the page mounts. Unleash refreshes the flag every 10 minutes, and a returning user starts from cached flags:
 * read on every render, a change would remount the homepage under the other copy and lose its state. It applies on
 * the next load instead.
 */
export function HomepageModuleProvider({ children }: HomepageModuleProviderProps) {
  const isPackageEnabled = useIsHomepagePackageEnabled()
  const [homepageModule] = useState<HomepageModule>(() => (isPackageEnabled ? homepagePackage : localHomepage))
  return <HomepageModuleContext.Provider value={homepageModule}>{children}</HomepageModuleContext.Provider>
}
