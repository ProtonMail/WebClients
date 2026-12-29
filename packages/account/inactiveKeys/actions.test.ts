import { combineReducers } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { DecryptedAddressKey, DecryptedKey, Key } from '@proton/shared/lib/interfaces/Key';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { getDecryptedAddressKeysHelper } from '@proton/shared/lib/keys/getDecryptedAddressKeys';
import { getDecryptedUserKeysHelper } from '@proton/shared/lib/keys/getDecryptedUserKeys';

import { addressKeysReducer } from '../addressKeys';
import { addressKeysListener } from '../addressKeys/listener';
import { addressesReducer } from '../addresses';
import { getModelState } from '../testing/getModelState';
import { getServerEvent } from '../tests/getServerEvent';
import { userReducer } from '../user';
import { userKeysReducer } from '../userKeys';
import { userKeysListener } from '../userKeys/listener';
import { checkHasLockedDataThunk } from './actions';
import { inactiveKeysReducer } from './index';

vi.mock('@protontech/crypto/srp', () => ({}));
vi.mock('@protontech/crypto', () => ({
    CryptoProxy: { clearKey: () => Promise.resolve(), getKeyInfo: () => Promise.resolve({ fingerprint: '' }) },
}));
vi.mock('@proton/shared/lib/keys/getDecryptedUserKeys', () => ({ getDecryptedUserKeysHelper: vi.fn() }));
vi.mock('@proton/shared/lib/keys/getDecryptedAddressKeys', () => ({ getDecryptedAddressKeysHelper: vi.fn() }));

const decryptUserKeys = vi.mocked(getDecryptedUserKeysHelper);
const decryptAddressKeys = vi.mocked(getDecryptedAddressKeysHelper);

const user = { Flags: {}, Keys: [{ ID: 'user-key', PrivateKey: 'locked' }] as Key[] } as UserModel;
const address = { ID: 'address', Keys: [{ ID: 'address-key', PrivateKey: '1' }] as Key[] } as Address;

const setup = () => {
    const { store, startListening } = getTestStore({
        preloadedState: { user: getModelState(user), addresses: getModelState([address]) },
        reducer: combineReducers({
            ...userReducer,
            ...addressesReducer,
            ...userKeysReducer,
            ...addressKeysReducer,
            inactiveKeys: inactiveKeysReducer,
        }),
        extraThunkArguments: { authentication: { getPassword: () => '' } } as ProtonThunkArguments,
    });
    userKeysListener(startListening);
    addressKeysListener(startListening);
    return store;
};

describe('checkHasLockedDataThunk', () => {
    beforeEach(() => {
        decryptUserKeys.mockReset().mockImplementation(async () => [{ ID: 'user-key' }] as DecryptedKey[]);
        decryptAddressKeys.mockReset().mockResolvedValue([{ ID: 'address-key' }] as DecryptedAddressKey[]);
    });

    it('is "no" when every key can be decrypted', async () => {
        expect(await setup().dispatch(checkHasLockedDataThunk())).toBe('no');
    });

    it('is "yes" when an address key can not be decrypted', async () => {
        decryptAddressKeys.mockResolvedValue([]);
        expect(await setup().dispatch(checkHasLockedDataThunk())).toBe('yes');
    });

    it('is "unknown" when the keys fail to load', async () => {
        decryptAddressKeys.mockRejectedValue(new Error('offline'));
        expect(await setup().dispatch(checkHasLockedDataThunk())).toBe('unknown');
    });

    it('waits for the address keys to be decrypted again after a user key is recovered', async () => {
        const store = setup();
        decryptAddressKeys.mockResolvedValue([]);
        expect(await store.dispatch(checkHasLockedDataThunk())).toBe('yes');

        decryptAddressKeys.mockResolvedValue([{ ID: 'address-key' }] as DecryptedAddressKey[]);
        store.dispatch(getServerEvent({ User: { ...user, Keys: [{ ...user.Keys[0], PrivateKey: 'recovered' }] } }));

        expect(await store.dispatch(checkHasLockedDataThunk())).toBe('no');
    });
});
