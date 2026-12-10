import { AccountClient } from '@protontech/account/client/account-client.ts'
import { LocalIdUrl } from '@protontech/account/session/local-id.ts'
import { ProtonFetch } from '@protontech/fetch/fetch.ts'
import { headerMiddleware } from '@protontech/fetch/middleware/headerMiddleware'
import { originMiddleware } from '@protontech/fetch/middleware/originMiddleware'
import { createPriorityMiddleware } from '@protontech/fetch/middleware/priorityMiddleware'
import { createRefreshMiddleware } from '@protontech/fetch/middleware/refreshMiddleware'
import { createRetryMiddleware } from '@protontech/fetch/middleware/retryMiddleware'
import { timeoutMiddleware } from '@protontech/fetch/middleware/timeoutMiddleware'
import { CookieStorage } from '@protontech/web-utils/cookie-storage.ts'
import { getRootDomain } from '@protontech/web-utils/url.ts'

import { createUnleash, loadCrypto, unleashReady } from '@proton/account/bootstrap'
import { getAllAddresses } from '@proton/shared/lib/api/addresses'
import { sortAddresses } from '@proton/shared/lib/mail/addresses'
import { getSettings } from '@proton/shared/lib/api/settings'
import { getUser } from '@proton/shared/lib/api/user'
import { getClientID } from '@proton/shared/lib/apps/helper'
import { getAppVersionStr } from '@proton/shared/lib/fetch/headers'
import type { User } from '@proton/shared/lib/interfaces/User'
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import type { UnleashClient } from '@proton/unleash/UnleashClient'
import noop from '@proton/utils/noop'
import { formatUser } from '@proton/shared/lib/user/helpers'

import { setLeanDrive } from '~/drive-sdk/drive'
import type { DocsSession } from '~/session/docsSession'
import { initializeDrive } from './initializeDrive'
import { createLeanApi } from './leanApi'

/**
 * The lean bootstrap: signs in with the account packages (`@protontech/account`, `@protontech/fetch`) instead of
 * `bootstrapApp`, and returns the app's `DocsSession` and Unleash client, or never returns while the page goes to account
 * to sign in.
 * For local development only, switched on by hand in `page.tsx`.
 *
 * Its `DocsSession` has the user, their settings, addresses and address keys, loaded once: no event loop, contact
 * emails or storage meter yet. It sets up its own Drive SDK client without Redux (`initializeDrive`), which the app's
 * `getDrive()` (`~/drive-sdk/drive`) returns.
 */
export async function leanBootstrapApp({
  config,
}: {
  config: ProtonConfig
}): Promise<{ session: DocsSession; unleashClient: UnleashClient }> {
  // The page's own loader, until the app's (BootLoader) shows, as the bootstrap's `init` hides it
  document.querySelector('.app-root-loader')?.classList.add('hidden')

  const url = new URL(window.location.href)
  // /u/1/recents is local ID 1 at /recents
  const localIdUrl = LocalIdUrl.fromUrl(url)
  let localId: number | undefined
  let signingOut = false

  const protonFetch = new ProtonFetch({
    config: {
      url: new URL('/api', url.origin),
      appVersion: getAppVersionStr(getClientID(config.APP_NAME), config.APP_VERSION),
      locale: 'en_US',
    },
    middlewares: [
      originMiddleware,
      headerMiddleware,
      createPriorityMiddleware(),
      createRetryMiddleware(),
      // Refreshing the tokens failed: sign out, without revoking the session, and come back once account forks it again
      createRefreshMiddleware(async () => {
        if (localId === undefined || signingOut) {
          return
        }
        signingOut = true
        const returnUrl = LocalIdUrl.fromUrl(new URL(window.location.href)).url
        window.location.assign(
          await accountClient.session.signOut({ type: 'unauthorized', localId, data: { href: returnUrl.href } }),
        )
      }),
      timeoutMiddleware,
    ],
  })

  // Account on this domain and port: docs.proton.me's is account.proton.me, local-sso's docs.proton.dev:4431's is
  // account.proton.dev:4431
  const accountUrl = new URL(url.origin)
  accountUrl.hostname = `account.${getRootDomain(url.hostname)}`

  const accountClient = new AccountClient({
    fetch: protonFetch.fetch,
    cookieStorage: new CookieStorage(),
    url,
    app: config.APP_NAME,
    accountUrl,
    // Sessions saved as the bootstrap saves them, so switching between the two keeps them
    legacyStorage: true,
  })

  const result = await accountClient.session.get({
    url: localIdUrl.url,
    localId: localIdUrl.localId,
    // Comes back with the session if the user goes through account
    data: { href: localIdUrl.url.href },
  })

  if (result.type === 'unauthorized') {
    window.location.assign(result.authorizeUrl)
    // The page goes to account
    return new Promise(() => {})
  }

  localId = result.session.localId
  protonFetch.setUid(result.session.uid)

  // Back to where the user was under /u/<localId>. Off /login, whose hash holds the fork's key, and /, to the homepage
  const returnUrl = new URL(result.data?.href ?? localIdUrl.url.href)
  if (returnUrl.pathname === '/login' || returnUrl.pathname === '/') {
    returnUrl.pathname = '/recents'
    returnUrl.hash = ''
  }
  returnUrl.pathname = `/u/${localId}${returnUrl.pathname}`
  window.history.replaceState(null, '', returnUrl)

  const api = createLeanApi(protonFetch.fetch)
  // The feature flags, as the bootstrap's: on the session's API, from the ones stored last time when there are some
  const unleashClient = createUnleash({ api })
  const [{ User }, { UserSettings }, addresses] = await Promise.all([
    api<{ User: User }>(getUser()),
    api<{ UserSettings: UserSettings }>(getSettings()),
    getAllAddresses(api).then(sortAddresses),
    // The crypto worker, which decrypts the keys, as the bootstrap loads it
    loadCrypto({ appName: config.APP_NAME, unleashClient }),
    // The flags before the app renders, as the bootstrap waits for them
    unleashReady({ unleashClient }).catch(noop),
  ])
  const user = formatUser(User)

  const { drive, getAddressKeys } = initializeDrive({
    fetch: protonFetch.fetch,
    api,
    user: User,
    addresses,
    keyPassword: result.session.keyPassword,
  })
  setLeanDrive(drive)

  const session: DocsSession = {
    api,
    uid: result.session.uid,
    localId,
    getUser: async () => user,
    getUserSettings: async () => UserSettings,
    getAddresses: async () => addresses,
    getAddressKeys,
    useUser: () => user,
    useUserSettings: () => UserSettings,
    useAddresses: () => addresses,
    // Never load: undefined is "loading"
    useContactEmails: () => undefined,
    useHomepageStorage: () => undefined,
    useIsAppOutdated: () => false,
    // Its Drive SDK client is set up already (setLeanDrive)
    useInitializeDrive: () => () => {},
    // v0 doesn't run on the lean bootstrap
    useV0Dependencies: () => ({}),
    useDocsNotificationsSettings: () => leanNotificationsSettings,
    // No event loop
    subscribeToCoreEvents: () => () => {},
  }
  return { session, unleashClient }
}

/**
 * The Docs email notifications settings on the lean bootstrap: a stand-in that never loads (`isReady` false, so nothing
 * offers to opt in), and doesn't change them
 */
const leanNotificationsSettings: ReturnType<DocsSession['useDocsNotificationsSettings']> = {
  emailNotificationsEnabled: null,
  emailTitleEnabled: null,
  isLoading: false,
  isSubmitting: false,
  isReady: false,
  changeEmailNotificationsEnabledValue: async () => {},
  changeDocumentTitleEnabledValue: async () => {},
  updateNotificationSettings: async () => {},
}
