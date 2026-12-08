import { createHooks } from '@proton/redux-utilities/hooks';

import { permissionCatalogThunk, selectPermissionCatalog } from './index';

const hooks = createHooks(permissionCatalogThunk, selectPermissionCatalog);

export const usePermissionCatalog = hooks.useValue;
export const useGetPermissionCatalog = hooks.useGet;
