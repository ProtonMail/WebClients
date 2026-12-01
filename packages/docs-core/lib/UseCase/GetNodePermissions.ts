import type { UseCaseInterface } from '../Domain/UseCase/UseCaseInterface'
import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { DocumentRole } from '@proton/docs-shared/Doc/DocumentRole'
import { Result } from '@proton/docs-shared/Result'
import { getErrorString } from '../Util/GetErrorString'
import type { CacheService } from '../Services/CacheService'
import type { CachableResult } from './CachableResult'
import { rawPermissionToRole } from '../Types/DocumentEntitlements'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { getSharingPermissions } from '../DriveSDK/getSharingPermissions'

type GetNodePermissionsResult = CachableResult & {
  role: DocumentRole
}

const NODE_PERMISSIONS_CACHE_KEY = 'node-permissions'

export class GetNodePermissions implements UseCaseInterface<GetNodePermissionsResult> {
  constructor(
    private cacheService: CacheService | undefined,
    private logger: LoggerInterface,
  ) {}

  async execute(nodeMeta: NodeMeta, options: { useCache: boolean }): Promise<Result<GetNodePermissionsResult>> {
    try {
      if (options.useCache && this.cacheService) {
        const cachedPermissions = await this.cacheService.getCachedValue({
          document: nodeMeta,
          key: NODE_PERMISSIONS_CACHE_KEY,
        })
        if (!cachedPermissions.isFailed()) {
          const value = cachedPermissions.getValue()
          if (value) {
            return Result.ok({ role: rawPermissionToRole(JSON.parse(value)), fromCache: true })
          }
        }
      }
    } catch (error) {
      this.logger.error('Failed to load node permissions from cache', getErrorString(error))
    }

    try {
      const permissions = await getSharingPermissions(nodeMeta)

      void this.cacheService?.cacheValue({
        document: nodeMeta,
        key: NODE_PERMISSIONS_CACHE_KEY,
        value: JSON.stringify(permissions),
      })

      const role = rawPermissionToRole(permissions)

      return Result.ok({ role, fromCache: false })
    } catch (error) {
      return Result.fail(getErrorString(error) ?? 'Failed to get node permissions')
    }
  }
}
