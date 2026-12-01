import type { UseCaseInterface } from '../Domain/UseCase/UseCaseInterface'
import { Result } from '@proton/docs-shared/Result'
import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { DocumentKeys } from '@proton/docs-shared/CryptoTypes'
import { getErrorString } from '../Util/GetErrorString'
import type { CacheService } from '../Services/CacheService'
import type { CachableResult } from './CachableResult'
import type { SessionKey } from '@protontech/crypto'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { getDocumentKeys, type PrimaryAddressKeys } from '../DriveSDK/getDocumentKeys'

type GetDocumentKeysResult = CachableResult & {
  keys: DocumentKeys
}

const CONTENT_KEY_CACHE_KEY = 'content-key'

type Base64String = string

export class GetDocumentKeys implements UseCaseInterface<GetDocumentKeysResult> {
  constructor(
    private cacheService: CacheService | undefined,
    private logger: LoggerInterface,
  ) {}

  async execute(
    nodeMeta: NodeMeta,
    options: { useCache: boolean },
    primaryAddressKeys?: PrimaryAddressKeys,
  ): Promise<Result<GetDocumentKeysResult>> {
    try {
      if (options.useCache && this.cacheService) {
        const cachedResult = await this.loadFromCache(this.cacheService, nodeMeta, primaryAddressKeys)
        if (!cachedResult.isFailed()) {
          const value = cachedResult.getValue()
          if (value) {
            return Result.ok(value)
          }
        }
      }
    } catch (error) {
      this.logger.error('Failed to load document keys from cache', getErrorString(error))
    }

    if (!primaryAddressKeys) {
      return Result.fail('No primary address keys found')
    }

    try {
      const documentContentKey = await getDocumentKeys(nodeMeta)

      const { keys: addressKeys, address } = primaryAddressKeys
      const keys: DocumentKeys = {
        documentContentKey,
        userAddressPrivateKey: addressKeys[0].privateKey,
        userOwnAddress: address,
      }

      void this.cacheService?.cacheValue({
        document: nodeMeta,
        key: CONTENT_KEY_CACHE_KEY,
        value: JSON.stringify(serializeSessionKey(keys.documentContentKey)),
      })

      return Result.ok({ keys, fromCache: false })
    } catch (error) {
      return Result.fail(getErrorString(error) ?? 'Failed to get document keys')
    }
  }

  private async loadFromCache(
    cacheService: CacheService,
    nodeMeta: NodeMeta,
    primaryAddressKeys?: PrimaryAddressKeys,
  ): Promise<Result<GetDocumentKeysResult | undefined>> {
    const cachedDocumentKey = await cacheService.getCachedValue({
      document: nodeMeta,
      key: CONTENT_KEY_CACHE_KEY,
    })

    if (cachedDocumentKey.isFailed()) {
      return Result.fail(cachedDocumentKey.getError())
    }

    const value = cachedDocumentKey.getValue()
    if (!value) {
      return Result.ok(undefined)
    }

    if (!primaryAddressKeys) {
      return Result.fail('No primary address keys found')
    }

    const { keys, address } = primaryAddressKeys
    const restoredKeys: DocumentKeys = {
      userAddressPrivateKey: keys[0].privateKey,
      userOwnAddress: address,
      documentContentKey: deserializeSessionKey(JSON.parse(value)),
    }

    return Result.ok({ keys: restoredKeys, fromCache: true })
  }
}

type CachedSessionKey = {
  data: Base64String
  algorithm: SessionKey['algorithm']
  aeadAlgorithm?: SessionKey['aeadAlgorithm']
}

function serializeSessionKey(sessionKey: SessionKey): CachedSessionKey {
  return {
    data: sessionKey.data.toBase64(),
    algorithm: sessionKey.algorithm,
    aeadAlgorithm: sessionKey.aeadAlgorithm,
  }
}

function deserializeSessionKey(cachedSessionKey: CachedSessionKey): SessionKey {
  return {
    data: Uint8Array.fromBase64(cachedSessionKey.data),
    algorithm: cachedSessionKey.algorithm,
    aeadAlgorithm: cachedSessionKey.aeadAlgorithm,
  } as SessionKey
}
