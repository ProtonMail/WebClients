import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { SETTINGS_LOG_AUTH_STATE, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import { selectEffectiveLogAuth } from './selectors';

const { ADVANCED, BASIC, DISABLE } = SETTINGS_LOG_AUTH_STATE;

const buildState = ({
    logAuth,
    enforced = false,
    organizationLogAuth,
}: {
    logAuth?: SETTINGS_LOG_AUTH_STATE;
    enforced?: boolean;
    organizationLogAuth?: SETTINGS_LOG_AUTH_STATE;
}) =>
    ({
        userSettings: {
            value:
                logAuth === undefined
                    ? undefined
                    : ({ LogAuth: logAuth, OrganizationPolicy: { Enforced: enforced ? 1 : 0 } } as UserSettings),
        },
        organization: {
            value:
                organizationLogAuth === undefined
                    ? undefined
                    : ({ Settings: { LogAuth: organizationLogAuth } } as OrganizationExtended),
        },
    }) as unknown as Parameters<typeof selectEffectiveLogAuth>[0];

describe('selectEffectiveLogAuth', () => {
    it("uses the user's own setting when no organization policy is enforced", () => {
        expect(selectEffectiveLogAuth(buildState({ logAuth: ADVANCED, organizationLogAuth: DISABLE }))).toEqual({
            value: ADVANCED,
            isEnforced: false,
            loading: false,
        });
    });

    it("uses the organization's setting when its log policy is enforced, whatever the user's own", () => {
        expect(
            selectEffectiveLogAuth(buildState({ logAuth: DISABLE, enforced: true, organizationLogAuth: BASIC }))
        ).toEqual({ value: BASIC, isEnforced: true, loading: false });
    });

    it('is loading until the user settings, and the organization when its policy applies, are there', () => {
        expect(selectEffectiveLogAuth(buildState({})).loading).toBe(true);
        expect(selectEffectiveLogAuth(buildState({ logAuth: BASIC, enforced: true })).loading).toBe(true);
        expect(selectEffectiveLogAuth(buildState({ logAuth: BASIC })).loading).toBe(false);
    });
});
