import { useEffect } from 'react';

import { entitlementCatalogThunk, selectEntitlementCatalog } from '@proton/account/entitlementCatalog';
import noop from '@proton/utils/noop';

import { useLumoDispatch, useLumoSelector } from '../../redux/hooks';

/**
 * The entitlement catalog (what each plan grants), loaded while `enabled`. Unlike `useEntitlementCatalog`, it never
 * throws: when the catalog can't be loaded it stays `undefined` (the limit popups then show no number). The catalog
 * is persisted, so it is usually there already. `isLoading` is true only while a load is
 * pending: it turns false when the catalog arrives or its load fails.
 */
export const useLumoEntitlementCatalog = (enabled: boolean) => {
    const dispatch = useLumoDispatch();
    const { value, error } = useLumoSelector(selectEntitlementCatalog);

    useEffect(() => {
        if (enabled) {
            dispatch(entitlementCatalogThunk()).catch(noop);
        }
    }, [dispatch, enabled]);

    return { entitlementCatalog: value, isLoading: enabled && value === undefined && error === undefined };
};
