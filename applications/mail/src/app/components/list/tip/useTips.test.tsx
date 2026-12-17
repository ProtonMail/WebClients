import { getModelState } from '@proton/account/testing/getModelState';
import useFeature from '@proton/features/useFeature';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { Entitlement } from '@proton/payments/core/entitlements/interface';
import { EntitlementScope, EntitlementType } from '@proton/payments/core/entitlements/interface';
import { makeEntitlements } from '@proton/payments/testing/makeEntitlements';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import { renderHook } from '../../../helpers/tests/render';
import useTips from './useTips';

vi.unmock('./useTips');
vi.mock('@proton/features/useFeature', () => {
    return { __esModule: true, default: vi.fn() };
});
vi.mock('../../../hooks/useHasSnoozedMessages', () => {
    return { __esModule: true, default: () => [false, false] };
});
vi.mock('../../../hooks/useHasScheduledMessages', () => {
    return { __esModule: true, default: () => [false, false] };
});
vi.mock('./useProtonTipsTelemetry', () => {
    return { __esModule: true, default: () => ({ sendCTAButtonClickedReport: vi.fn() }) };
});

const tipsSnoozedLongAgo = 0;

const businessOrganizationEntitlement: Entitlement = {
    Name: EntitlementName.Business,
    Type: EntitlementType.Switch,
    Quantity: 1,
    Scope: EntitlementScope.Organization,
};

const renderUseTips = (organizationEntitlements: Entitlement[]) => {
    return renderHook({
        useCallback: useTips,
        preloadedState: {
            entitlements: getModelState(makeEntitlements(organizationEntitlements)),
            userSettings: getModelState({
                Flags: {},
                Email: {},
                Phone: {},
                '2FA': {},
                UsedClientFlags: 0,
                BreachAlerts: { Eligible: 1, Value: 1 },
            } as UserSettings),
        },
    });
};

describe('useTips', () => {
    beforeEach(() => {
        vi.mocked(useFeature).mockReturnValue({
            feature: { Value: tipsSnoozedLongAgo },
        } as unknown as ReturnType<typeof useFeature>);
    });

    it('displays tips when the organization has no business entitlement', async () => {
        const { result } = await renderUseTips([]);

        expect(result.current.shouldDisplayTips).toBe(true);
    });

    it('hides tips when the organization has the business entitlement', async () => {
        const { result } = await renderUseTips([businessOrganizationEntitlement]);

        expect(result.current.shouldDisplayTips).toBe(false);
    });
});
