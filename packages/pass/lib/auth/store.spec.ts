import createStore from '@proton/shared/lib/helpers/store';

import { getEpoch } from '../../utils/time/epoch';
import { LockMode } from './lock/types';
import { createAuthStore } from './store';
import { decodeUserData, encodeUserDataLegacy } from './store.utils';

describe('`AuthStore` userData', () => {
    test('V1 (backward compat): `setUserData` accepts legacy format and `decodeUserData` handles V1 transparently', () => {
        const authStore = createAuthStore(createStore());
        authStore.setUserData(encodeUserDataLegacy('legacy@example.com', 'Legacy User'));

        const result = decodeUserData(authStore.getUserData());
        expect(result.PrimaryEmail).toBe('legacy@example.com');
        expect(result.DisplayName).toBe('Legacy User');
    });
});

describe('`AuthStore::isLockExpired`', () => {
    const setup = (mode: LockMode, ttl?: number, lastExtendTime?: number) => {
        const authStore = createAuthStore(createStore());
        authStore.setLockMode(mode);
        authStore.setLockTTL(ttl);
        authStore.setLockLastExtendTime(lastExtendTime);
        return authStore;
    };

    test('true once the TTL elapsed since the last extension', () => {
        expect(setup(LockMode.PASSWORD, 60, getEpoch() - 61).isLockExpired()).toBe(true);
    });

    test('false within the TTL', () => {
        expect(setup(LockMode.PASSWORD, 60, getEpoch() - 30).isLockExpired()).toBe(false);
    });

    test('false without lock, TTL or extension time', () => {
        expect(setup(LockMode.NONE, 60, 0).isLockExpired()).toBe(false);
        expect(setup(LockMode.PASSWORD, undefined, 0).isLockExpired()).toBe(false);
        expect(setup(LockMode.PASSWORD, 60, undefined).isLockExpired()).toBe(false);
    });
});
