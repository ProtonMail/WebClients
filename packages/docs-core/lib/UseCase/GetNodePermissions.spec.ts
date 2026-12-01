import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import { SHARE_MEMBER_PERMISSIONS } from '@proton/shared/lib/drive/permissions'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { getSharingPermissions } from '../DriveSDK/getSharingPermissions'
import { rawPermissionToRole } from '../Types/DocumentEntitlements'
import { GetNodePermissions } from './GetNodePermissions'

vi.mock('../DriveSDK/getSharingPermissions', () => ({ getSharingPermissions: vi.fn() }))

describe('GetNodePermissions', () => {
  const nodeMeta: NodeMeta = { volumeId: 'volume', linkId: 'link' }
  const logger = { error: vi.fn(), info: vi.fn() } as unknown as LoggerInterface

  beforeEach(() => {
    vi.mocked(getSharingPermissions).mockResolvedValue(SHARE_MEMBER_PERMISSIONS.EDITOR)
  })

  // There's no cache when the session has no client key to encrypt it with
  it('loads the permissions without a cache', async () => {
    const result = await new GetNodePermissions(undefined, logger).execute(nodeMeta, { useCache: true })

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toEqual({
      role: rawPermissionToRole(SHARE_MEMBER_PERMISSIONS.EDITOR),
      fromCache: false,
    })
    expect(logger.error).not.toHaveBeenCalled()
  })
})
