import type { ReactNode } from 'react'
import { useCallback, useContext, useMemo } from 'react'

import { useAddresses, useGetAddresses } from '@proton/account/addresses/hooks'
import { useGetAddressKeys } from '@proton/account/addressKeys/hooks'
import { useContactEmails } from '@proton/account/contactEmails/hooks'
import { useGetUser, useUser } from '@proton/account/user/hooks'
import { useGetUserSettings, useUserSettings } from '@proton/account/userSettings/hooks'
import { useApi } from '@proton/app-context/useApi'
import { useDocsNotificationsSettings } from '@proton/components/hooks/docs/useDocsNotificationsSettings'
import { useCreateDocumentNode } from '@proton/docs-core/Crypto/useCreateDocumentNode'
import { useGetCacheConfig } from '@proton/docs-core/Crypto/useGetCacheConfig'
import { useGetVerificationKey } from '@proton/docs-core/Crypto/useGetVerificationKey'
import { useDrive } from '@proton/drive/sdk'
import EventManagerContext from '@proton/components/containers/eventManager/context'
import useApiStatus from '@proton/components/hooks/useApiStatus'
import useAuthentication from '@proton/components/hooks/useAuthentication'

import { type DocsSession, DocsSessionProvider, type V0Dependencies } from './docsSession'
import { useHomepageStorage } from '../routes/(user)/(homepage)/__utils/useHomepageStorage'

function useBootstrappedUser() {
  return useUser()[0]
}

function useBootstrappedUserSettings() {
  return useUserSettings()[0]
}

function useBootstrappedAddresses() {
  return useAddresses()[0]
}

function useBootstrappedContactEmails() {
  return useContactEmails()[0]
}

function useBootstrappedIsAppOutdated() {
  return useApiStatus().appVersionBad
}

function useBootstrappedInitializeDrive() {
  return useDrive().init
}

function useBootstrappedV0Dependencies(): V0Dependencies {
  const api = useApi()
  return {
    getCacheConfig: useGetCacheConfig(),
    getVerificationKey: useGetVerificationKey(api),
    createDocumentNode: useCreateDocumentNode(api),
  }
}

function useBootstrappedHomepageStorage() {
  return useHomepageStorage(useAuthentication().getLocalID())
}

export type BootstrappedDocsSessionProviderProps = {
  children: ReactNode
}

/**
 * The `DocsSession` of the bootstrap (`@proton/account`'s), from its contexts: `ApiProvider`,
 * `AuthenticationProvider`, `EventManagerProvider` and the Redux store. Rendered under them, by the private app and by
 * the public apps.
 */
export function BootstrappedDocsSessionProvider({ children }: BootstrappedDocsSessionProviderProps) {
  const api = useApi()
  const authentication = useAuthentication()
  // Not `useEventManager()`, which throws without one: the public apps have none, and never subscribe
  const eventManager = useContext(EventManagerContext)
  const getUser = useGetUser()
  const getUserSettings = useGetUserSettings()
  const getAddresses = useGetAddresses()
  const getAddressKeys = useGetAddressKeys()
  const subscribeToCoreEvents = useCallback<DocsSession['subscribeToCoreEvents']>(
    // The public apps have no event manager, so no account events: subscribing there does nothing
    (listener) => eventManager?.subscribe(listener) ?? (() => {}),
    [eventManager],
  )

  const session = useMemo<DocsSession>(
    () => ({
      api,
      // Read when used, as `useAuthentication()`'s are: the authentication store holds them
      get uid() {
        return authentication.UID
      },
      get localId() {
        return authentication.getLocalID()
      },
      getUser,
      getUserSettings,
      getAddresses,
      getAddressKeys,
      useUser: useBootstrappedUser,
      useUserSettings: useBootstrappedUserSettings,
      useIsAppOutdated: useBootstrappedIsAppOutdated,
      useAddresses: useBootstrappedAddresses,
      useContactEmails: useBootstrappedContactEmails,
      useHomepageStorage: useBootstrappedHomepageStorage,
      useInitializeDrive: useBootstrappedInitializeDrive,
      useV0Dependencies: useBootstrappedV0Dependencies,
      useDocsNotificationsSettings,
      subscribeToCoreEvents,
    }),
    [api, authentication, subscribeToCoreEvents, getUser, getUserSettings, getAddresses, getAddressKeys],
  )

  return <DocsSessionProvider session={session}>{children}</DocsSessionProvider>
}
