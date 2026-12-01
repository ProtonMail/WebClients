import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import type { SessionKey } from '@protontech/crypto'
import type { PrimaryAddressKeys } from '../DriveSDK/getDocumentKeys'
import { getDocumentKeys } from '../DriveSDK/getDocumentKeys'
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
})
