import { combineReducers, configureStore } from '@reduxjs/toolkit';

import { permissionCatalogReducer, permissionCatalogThunk } from './index';

it('requests the catalog again after a failed request', async () => {
    const catalog = [{ Permission: 'account.user.read', PermissionFlags: 0 }];
    const api = vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ Catalog: catalog });
    const store = configureStore({
        reducer: combineReducers(permissionCatalogReducer),
        middleware: (getDefault) => getDefault({ thunk: { extraArgument: { api } } }),
    });
    const load = () => store.dispatch(permissionCatalogThunk() as any);

    await expect(load()).rejects.toThrow('Offline');
    // The failed request is cleared right after it rejects
    await new Promise((resolve) => setTimeout(resolve));

    expect(await load()).toEqual(catalog);
    expect(api).toHaveBeenCalledTimes(2);
});
