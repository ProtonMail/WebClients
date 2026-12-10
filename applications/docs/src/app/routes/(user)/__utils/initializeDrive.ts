import { CryptoProxy, type PublicKeyReference } from '@protontech/crypto'
import { computeKeyPassword, generateKeySalt, getSrp } from '@protontech/crypto/srp'
import {
  MemoryCache,
  OpenPGPCryptoWithCryptoProxy,
  ProtonDriveClient,
  type ProtonDriveAccount,
  type ProtonDriveClientContructorParameters,
  type ProtonDriveAccountAddress,
  type ProtonDriveHTTPClient,
} from '@protontech/drive-sdk'

import { getAllPublicKeys } from '@proton/shared/lib/api/keys'
import { ADDRESS_STATUS } from '@proton/shared/lib/constants'
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors'
import { canonicalizeInternalEmail } from '@proton/shared/lib/helpers/email'
import type { Address } from '@proton/shared/lib/interfaces/Address'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import type { DecryptedAddressKey } from '@proton/shared/lib/interfaces/Key'
import type { User } from '@proton/shared/lib/interfaces/User'
import { getDecryptedAddressKeysHelper } from '@proton/shared/lib/keys/getDecryptedAddressKeys'
import { getDecryptedUserKeysHelper } from '@proton/shared/lib/keys/getDecryptedUserKeys'
import { srpGetVerify } from '@proton/shared/lib/srp'

type InitializeDriveOptions = {
  /** The session's `ProtonFetch.fetch`, which sends its UID and refreshes it */
  fetch: typeof globalThis.fetch
  /** `@proton/shared`'s `Api` on that fetch */
  api: Api
  user: User
  addresses: Address[]
  /** Decrypts the user's keys */
  keyPassword: string
}

/**
 * The lean bootstrap's Drive SDK client, without Redux: what `@proton/drive/sdk`'s `useDrive().init` builds, but on the
 * lean session instead of the store's addresses and keys, as `experimental/standalone-homepage-authenticated` does.
 * The lean bootstrap makes it the one the app's `getDrive()` (`~/drive-sdk/drive`) returns.
 *
 * Without `useDrive`'s telemetry, feature flags, latest event IDs and photos client.
 */
export function initializeDrive({ fetch, api, user, addresses, keyPassword }: InitializeDriveOptions) {
  const getAddressKeys = createGetAddressKeys({ user, addresses, keyPassword })
  const drive = new ProtonDriveClient({
    httpClient: createHttpClient(fetch),
    entitiesCache: new MemoryCache(),
    cryptoCache: new MemoryCache(),
    account: createAccount({ api, addresses, getAddressKeys }),
    openPGPCryptoModule: new OpenPGPCryptoWithCryptoProxy(CryptoProxy),
    srpModule: createSrpModule(api),
    config: { baseUrl: `${window.location.host}/api` },
  })
  return { drive, getAddressKeys }
}

/** Each address's decrypted keys, decrypted once, on first use. */
function createGetAddressKeys({ user, addresses, keyPassword }: Omit<InitializeDriveOptions, 'fetch' | 'api'>) {
  let userKeys: ReturnType<typeof getDecryptedUserKeysHelper> | undefined
  const addressKeys = new Map<string, Promise<DecryptedAddressKey[]>>()

  return (addressId: string): Promise<DecryptedAddressKey[]> => {
    let keys = addressKeys.get(addressId)
    if (!keys) {
      const address = addresses.find(({ ID }) => ID === addressId)
      if (!address) {
        return Promise.reject(new Error(`No address ${addressId}`))
      }
      userKeys ??= getDecryptedUserKeysHelper(user, keyPassword)
      keys = userKeys.then((decrypted) => getDecryptedAddressKeysHelper(address.Keys, user, decrypted, keyPassword))
      keys.catch(() => addressKeys.delete(addressId))
      addressKeys.set(addressId, keys)
    }
    return keys
  }
}

/** The user's addresses and keys, and others' public keys, as `@proton/drive`'s `useAccount` gives them. */
function createAccount({
  api,
  addresses,
  getAddressKeys,
}: {
  api: Api
  addresses: Address[]
  getAddressKeys: (addressId: string) => Promise<DecryptedAddressKey[]>
}): ProtonDriveAccount {
  const getOwnAddress = async (emailOrAddressId: string) => {
    const address = addresses.find(
      ({ ID, Email }) =>
        ID === emailOrAddressId || canonicalizeInternalEmail(Email) === canonicalizeInternalEmail(emailOrAddressId),
    )
    if (!address) {
      throw new Error('No address found')
    }
    const keys = await getAddressKeys(address.ID)
    return {
      email: address.Email,
      addressId: address.ID,
      primaryKeyIndex: 0,
      isDisabled: address.Status !== ADDRESS_STATUS.STATUS_ENABLED,
      keys: keys.map(({ ID, privateKey }) => ({ id: ID, key: privateKey })),
    }
  }

  const publicKeys = new Map<string, Promise<PublicKeyReference[]>>()

  // Others' keys from the API, once per email. Own addresses' keys, unless the address is disabled: then the API's too
  const getPublicKeys = async (email: string, forceRefresh?: boolean) => {
    let disabledOwnKeys: PublicKeyReference[] = []
    try {
      const address = await getOwnAddress(email)
      const keys = address.keys.map(({ key }) => key)
      if (!address.isDisabled) {
        return keys
      }
      disabledOwnKeys = keys
    } catch {}

    let keys = forceRefresh ? undefined : publicKeys.get(email)
    if (!keys) {
      keys = fetchPublicKeys(api, email)
      keys.catch(() => publicKeys.delete(email))
      publicKeys.set(email, keys)
    }
    return [...(await keys), ...disabledOwnKeys]
  }

  const getOwnAddresses = (): Promise<ProtonDriveAccountAddress[]> =>
    Promise.all(addresses.map(({ ID }) => getOwnAddress(ID)))

  return {
    getOwnPrimaryAddress: async () => {
      const [primary] = addresses
      if (!primary) {
        throw new Error('No primary address found')
      }
      return getOwnAddress(primary.ID)
    },
    getOwnAddress,
    getOwnAddresses,
    getPublicKeys,
    hasProtonAccount: async (email) => {
      try {
        return (await getPublicKeys(email)).length > 0
      } catch {
        return false
      }
    },
  }
}

async function fetchPublicKeys(api: Api, email: string): Promise<PublicKeyReference[]> {
  type Keys = { Keys: { PublicKey: string }[] }
  const response = await api<{ Address: Keys; Unverified?: Keys }>(
    getAllPublicKeys({ Email: email, InternalOnly: 1 }),
  ).catch((error) => {
    // No such address, or an external one: no keys
    const code = error?.data?.Code
    if (
      code === API_CUSTOM_ERROR_CODES.KEY_GET_ADDRESS_MISSING ||
      code === API_CUSTOM_ERROR_CODES.KEY_GET_DOMAIN_EXTERNAL
    ) {
      return { Address: { Keys: [] }, Unverified: undefined }
    }
    throw error
  })
  const keys =
    response.Address.Keys.length === 0 && response.Unverified ? response.Unverified.Keys : response.Address.Keys
  return Promise.all(keys.map(({ PublicKey }) => CryptoProxy.importPublicKey({ armoredKey: PublicKey })))
}

/** The SDK's API requests through the session's fetch, and its storage requests (blocks) as they are, without cookies. */
function createHttpClient(fetchApi: typeof globalThis.fetch): ProtonDriveHTTPClient {
  return {
    fetchJson: ({ url, method, headers, json, body, signal }) => {
      const requestHeaders = new Headers(headers)
      if (json) {
        requestHeaders.set('content-type', 'application/json')
      }
      return fetchApi(url, { method, headers: requestHeaders, body: json ? JSON.stringify(json) : body, signal })
    },
    fetchBlob: ({ url, method, headers, body, signal }) =>
      fetch(url, { method, headers, body, signal, credentials: 'omit', cache: 'no-store' }),
  }
}

/** As `@proton/drive`'s `useSrpModule`, on the session's `Api`. */
function createSrpModule(api: Api): ProtonDriveClientContructorParameters['srpModule'] {
  return {
    getSrp: (version, modulus, serverEphemeral, salt, password) =>
      getSrp({ Version: version, Modulus: modulus, ServerEphemeral: serverEphemeral, Salt: salt }, { password }),
    getSrpVerifier: async (password) => {
      const { Auth } = await srpGetVerify({ api, credentials: { password } })
      return { modulusId: Auth.ModulusID, version: Auth.Version, salt: Auth.Salt, verifier: Auth.Verifier }
    },
    computeKeyPassword,
    generateKeySalt,
  }
}
