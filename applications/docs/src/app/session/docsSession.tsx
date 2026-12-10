import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

import type { useDocsNotificationsSettings } from '@proton/components/hooks/docs/useDocsNotificationsSettings'
import type { useCreateDocumentNode } from '@proton/docs-core/Crypto/useCreateDocumentNode'
import type { useGetCacheConfig } from '@proton/docs-core/Crypto/useGetCacheConfig'
import type { useGetVerificationKey } from '@proton/docs-core/Crypto/useGetVerificationKey'
import type { useDrive } from '@proton/drive/sdk'
import type { Address } from '@proton/shared/lib/interfaces/Address'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact'
import type { GetAddressKeys } from '@proton/shared/lib/interfaces/hooks/GetAddressKeys'
import type { UserModel } from '@proton/shared/lib/interfaces/User'
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings'

import type { HomepageStorage } from '~/homepage'

/**
 * Everything the app reads from the session it runs in, whichever bootstrap made it: the private app's signed-in session
 * or a public link's. The app reads it only through `useDocsSession()`, never the bootstrap's own contexts, so another
 * bootstrap can run the app by providing its own `DocsSession`.
 *
 * Its values are the session's and don't change while it lasts. What changes with the account's events comes as hooks (`useUser`...), so each
 * component subscribes to what it reads, and only where it's mounted, as the account's own hooks do.
 */
export type DocsSession = {
  /** Proton's API client. `@proton/shared`'s `Api` (`api(config)`), as all of the app's calls take it */
  api: Api
  /**
   * The session's UID. Typed as the private app has it, always; a public link opened while signed out has none, so
   * what runs there checks it
   */
  uid: string
  /** The session's local ID, the `N` of `/u/N`; none for a public link opened while signed out */
  localId: number | undefined

  getUser: () => Promise<UserModel>
  getUserSettings: () => Promise<UserSettings>
  getAddresses: () => Promise<Address[]>
  getAddressKeys: GetAddressKeys

  /** The signed-in user, kept up to date with the account's events */
  useUser: () => UserModel
  /** The user's settings, kept up to date with the account's events */
  useUserSettings: () => UserSettings
  /** The user's addresses, undefined while they load */
  useAddresses: () => Address[] | undefined
  /** The user's contacts' emails, undefined while they load */
  useContactEmails: () => ContactEmail[] | undefined
  /** The storage meter of the homepage's sidebar, undefined while the user loads */
  useHomepageStorage: () => HomepageStorage | undefined

  /** Whether the API refused a call because this app's version is too old; refreshing the page fixes it */
  useIsAppOutdated: () => boolean

  /**
   * The function that sets up the app's Drive SDK client (`~/drive-sdk/drive`'s `getDrive()`), as `@proton/drive`'s
   * `useDrive().init`, which the private app calls once, while `getDrive()` returns undefined. The lean bootstrap's
   * does nothing: its client is set up already
   */
  useInitializeDrive: () => ReturnType<typeof useDrive>['init']

  /**
   * What v0's docs-core `Application` (`useInitializeApplication`) takes from the bootstrap, to verify signatures, create
   * documents and cache them: the bootstrap's docs-core hooks. The lean bootstrap's has none, as v0 doesn't run on it
   */
  useV0Dependencies: () => V0Dependencies

  /**
   * The user's Docs email notifications settings, loaded once, and how to change them (`DocsNotificationsProvider`). The
   * lean bootstrap's are a stand-in that never loads
   */
  useDocsNotificationsSettings: () => ReturnType<typeof useDocsNotificationsSettings>

  /** Calls `listener` with each event of the account's event loop, if the session has one (the public apps don't). Returns the function that stops it */
  subscribeToCoreEvents: (listener: (event: unknown) => void) => () => void
}

export type V0Dependencies = {
  getCacheConfig?: ReturnType<typeof useGetCacheConfig>
  getVerificationKey?: ReturnType<typeof useGetVerificationKey>
  createDocumentNode?: ReturnType<typeof useCreateDocumentNode>
}

const DocsSessionContext = createContext<DocsSession | undefined>(undefined)

export function useDocsSession() {
  const value = useContext(DocsSessionContext)
  if (!value) {
    throw new Error('Missing DocsSession context: render the app in a DocsSessionProvider')
  }
  return value
}

export type DocsSessionProviderProps = {
  session: DocsSession
  children: ReactNode
}

export function DocsSessionProvider({ session, children }: DocsSessionProviderProps) {
  return <DocsSessionContext.Provider value={session}>{children}</DocsSessionContext.Provider>
}
