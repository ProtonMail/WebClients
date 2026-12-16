import { renderHook } from '@testing-library/react';

import { useEligibleTrials } from '@proton/account/eligibleTrials/hooks';
import { PLANS } from '@proton/payments/core/constants';

import { useIsVPNPlanWithoutTrialVariant } from './useIsVPNPlanWithoutTrialVariant';

vi.mock('@proton/account/eligibleTrials/hooks');

const mockUseEligibleTrials = vi.mocked(useEligibleTrials);

beforeEach(() => {
    vi.clearAllMocks();
    mockUseEligibleTrials.mockReturnValue({
        eligibleTrials: {
            trialPlans: ['bundle2022', 'mail2022', 'drive2022', 'pass2023', 'vpn2024'],
            creditCardRequiredPlans: ['bundle2022', 'vpn2024'],
        },
        loading: false,
        fetchEligibleTrials: vi.fn(),
    });
});

describe('useIsVPNPlanWithoutTrialVariant', () => {
    it('returns true when the plan requires a credit card', () => {
        expect(renderHook(() => useIsVPNPlanWithoutTrialVariant(PLANS.VPN2024)).result.current).toBe(true);
        expect(renderHook(() => useIsVPNPlanWithoutTrialVariant(PLANS.BUNDLE)).result.current).toBe(true);
    });

    it('returns false when the plan does not require a credit card', () => {
        const { result } = renderHook(() => useIsVPNPlanWithoutTrialVariant(PLANS.MAIL));

        expect(result.current).toBe(false);
    });
});
