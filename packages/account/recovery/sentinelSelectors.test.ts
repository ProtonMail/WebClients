import { SETTINGS_PROTON_SENTINEL_STATE } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import { selectLegacySentinel } from './sentinelSelectors';

const getState = ({ isPrivate, sentinel }: { isPrivate: boolean; sentinel: SETTINGS_PROTON_SENTINEL_STATE }) =>
    ({
        user: { value: { isPrivate } as UserModel },
        userSettings: { value: { HighSecurity: { Value: sentinel } } as UserSettings },
    }) as unknown as Parameters<typeof selectLegacySentinel>[0];

describe('selectLegacySentinel', () => {
    it.each([
        { isPrivate: true, sentinel: SETTINGS_PROTON_SENTINEL_STATE.ENABLED, expected: true },
        { isPrivate: true, sentinel: SETTINGS_PROTON_SENTINEL_STATE.DISABLED, expected: false },
        { isPrivate: false, sentinel: SETTINGS_PROTON_SENTINEL_STATE.ENABLED, expected: false },
    ])('isPrivate $isPrivate, Sentinel $sentinel → $expected', ({ isPrivate, sentinel, expected }) => {
        expect(selectLegacySentinel(getState({ isPrivate, sentinel }))).toEqual({
            hasSentinelRecoveryRules: expected,
            loading: false,
        });
    });

    it('is loading until the user is known', () => {
        const state = {
            user: { value: undefined },
            userSettings: { value: { HighSecurity: { Value: SETTINGS_PROTON_SENTINEL_STATE.ENABLED } } },
        } as unknown as Parameters<typeof selectLegacySentinel>[0];

        expect(selectLegacySentinel(state).loading).toBe(true);
    });
});
