import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';

import { domainsActions } from '../domains';
import { domainAddressesThunk, domainsAddressesReducer, selectDomainAddresses } from './index';

describe('domainAddresses', () => {
    const setup = () => {
        const api = vi.fn(async () => ({ Addresses: [], Total: 0 }));
        const { store } = getTestStore({
            reducer: { ...domainsAddressesReducer },
            extraThunkArguments: { api } as unknown as ProtonThunkArguments,
        });
        return { store, api };
    };

    it('refetches the addresses of a domain updated by event loop v6, and drops deleted domains', async () => {
        const { store, api } = setup();
        await store.dispatch(domainAddressesThunk({ domainID: 'updated' }));
        await store.dispatch(domainAddressesThunk({ domainID: 'deleted' }));
        await store.dispatch(domainAddressesThunk({ domainID: 'untouched' }));
        expect(api).toHaveBeenCalledTimes(3);

        store.dispatch(domainsActions.eventLoopV6({ upsert: [{ ID: 'updated' } as Domain], delete: ['deleted'] }));
        expect(selectDomainAddresses(store.getState()).deleted).toBeUndefined();

        await store.dispatch(domainAddressesThunk({ domainID: 'updated' }));
        await store.dispatch(domainAddressesThunk({ domainID: 'untouched' }));
        expect(api).toHaveBeenCalledTimes(4);
    });
});
