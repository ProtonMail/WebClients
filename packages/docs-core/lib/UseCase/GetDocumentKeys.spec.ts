import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { Result } from '@proton/docs-shared/Result'
import type { SessionKey } from '@protontech/crypto'
import type { PrimaryAddressKeys } from '../DriveSDK/getDocumentKeys'
import { getDocumentKeys } from '../DriveSDK/getDocumentKeys'
import type { CacheService } from '../Services/CacheService'
import { GetDocumentKeys } from './GetDocumentKeys'

vi.mock('../DriveSDK/getDocumentKeys', () => ({ getDocumentKeys: vi.fn() }))

describe('GetDocumentKeys', () => {
  const nodeMeta: NodeMeta = { volumeId: 'volume', linkId: 'link' }
  const sessionKey = { data: new Uint8Array([1]), algorithm: 'aes256' } as SessionKey
  const primaryAddressKeys = {
    keys: [{ ID: 'key', privateKey: 'private-key' }],
    address: 'user@proton.me',
  } as unknown as PrimaryAddressKeys
  const logger = { error: vi.fn(), info: vi.fn() } as unknown as LoggerInterface

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getDocumentKeys).mockResolvedValue(sessionKey)
  })

  // There's no cache when the session has no client key to encrypt it with
  it('loads the keys without a cache', async () => {
    const result = await new GetDocumentKeys(undefined, logger).execute(
      nodeMeta,
      { useCache: true },
      primaryAddressKeys,
    )

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toEqual({
      keys: {
        documentContentKey: sessionKey,
        userAddressPrivateKey: 'private-key',
        userOwnAddress: 'user@proton.me',
      },
      fromCache: false,
    })
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('fetches the content key while the address keys load', async () => {
    let resolveAddressKeys: (keys: PrimaryAddressKeys) => void = () => {}
    const addressKeys = new Promise<PrimaryAddressKeys>((resolve) => (resolveAddressKeys = resolve))

    const result = new GetDocumentKeys(undefined, logger).execute(nodeMeta, { useCache: true }, addressKeys)
    await vi.waitFor(() => expect(getDocumentKeys).toHaveBeenCalledWith(nodeMeta))
    resolveAddressKeys(primaryAddressKeys)

    expect((await result).getValue().keys.userOwnAddress).toBe('user@proton.me')
  })

  it('fails when the address keys fail', async () => {
    const result = await new GetDocumentKeys(undefined, logger).execute(
      nodeMeta,
      { useCache: true },
      Promise.reject(new Error('Address is not available')),
    )

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toContain('Address is not available')
  })

  it('reads the content key from the cache while the address keys load', async () => {
    const cacheService = {
      getCachedValue: vi.fn().mockResolvedValue(Result.ok(JSON.stringify({ data: 'AQ==', algorithm: 'aes256' }))),
      cacheValue: vi.fn(),
    } as unknown as CacheService

    const result = await new GetDocumentKeys(cacheService, logger).execute(
      nodeMeta,
      { useCache: true },
      Promise.resolve(primaryAddressKeys),
    )

    expect(result.getValue()).toEqual({
      keys: { documentContentKey: sessionKey, userAddressPrivateKey: 'private-key', userOwnAddress: 'user@proton.me' },
      fromCache: true,
    })
    expect(getDocumentKeys).not.toHaveBeenCalled()
    expect(cacheService.cacheValue).not.toHaveBeenCalled()
  })

  it('fetches the content key when the cache can not be read', async () => {
    const cacheService = {
      getCachedValue: vi.fn().mockResolvedValue(Result.fail('Failed to decrypt cached value')),
      cacheValue: vi.fn(),
    } as unknown as CacheService

    const result = await new GetDocumentKeys(cacheService, logger).execute(
      nodeMeta,
      { useCache: true },
      primaryAddressKeys,
    )

    expect(result.getValue().fromCache).toBe(false)
    expect(getDocumentKeys).toHaveBeenCalledWith(nodeMeta)
    expect(logger.error).not.toHaveBeenCalled()
  })
})
