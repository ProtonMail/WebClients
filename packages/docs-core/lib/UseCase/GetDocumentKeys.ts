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

  /**
   * The content key is read from the cache or fetched while `primaryAddressKeys` load.
   */
  async execute(
    nodeMeta: NodeMeta,
    options: { useCache: boolean },
    primaryAddressKeys?: PrimaryAddressKeys | Promise<PrimaryAddressKeys>,
  ): Promise<Result<GetDocumentKeysResult>> {
    let cachedContentKey: SessionKey | undefined
    try {
      if (options.useCache && this.cacheService) {
        const cachedResult = await this.loadFromCache(this.cacheService, nodeMeta)
        cachedContentKey = cachedResult.isFailed() ? undefined : cachedResult.getValue()
      }
    } catch (error) {
      this.logger.error('Failed to load document keys from cache', getErrorString(error))
    }

    try {
      const [documentContentKey, addressKeys] = await Promise.all([
        cachedContentKey ?? getDocumentKeys(nodeMeta),
        primaryAddressKeys,
      ])

      if (!addressKeys) {
        return Result.fail('No primary address keys found')
      }

      const keys: DocumentKeys = {
        documentContentKey,
        userAddressPrivateKey: addressKeys.keys[0].privateKey,
        userOwnAddress: addressKeys.address,
      }

      if (!cachedContentKey) {
        void this.cacheService?.cacheValue({
          document: nodeMeta,
          key: CONTENT_KEY_CACHE_KEY,
          value: JSON.stringify(serializeSessionKey(documentContentKey)),
        })
      }

      return Result.ok({ keys, fromCache: !!cachedContentKey })
    } catch (error) {
      return Result.fail(getErrorString(error) ?? 'Failed to get document keys')
    }
  }

  private async loadFromCache(cacheService: CacheService, nodeMeta: NodeMeta): Promise<Result<SessionKey | undefined>> {
    const cachedDocumentKey = await cacheService.getCachedValue({
      document: nodeMeta,
      key: CONTENT_KEY_CACHE_KEY,
    })

    if (cachedDocumentKey.isFailed()) {
      return Result.fail(cachedDocumentKey.getError())
    }

    const value = cachedDocumentKey.getValue()
    return Result.ok(value ? deserializeSessionKey(JSON.parse(value)) : undefined)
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
