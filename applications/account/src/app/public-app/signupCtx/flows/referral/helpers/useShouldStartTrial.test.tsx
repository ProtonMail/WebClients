import { renderHook } from '@testing-library/react';

import { useEligibleTrials } from '@proton/account/eligibleTrials/hooks';
import { PLANS } from '@proton/payments/core/constants';

import { useShouldStartTrial } from './useShouldStartTrial';

vi.mock('@proton/account/eligibleTrials/hooks');

const mockUseEligibleTrials = vi.mocked(useEligibleTrials);

const createEligibleTrialsMock = (
    overrides: Partial<{ trialPlans: string[]; creditCardRequiredPlans: string[] }> = {}
) => ({
    eligibleTrials: {
        trialPlans: ['bundle2022', 'mail2022', 'drive2022', 'pass2023', 'vpn2024'],
        creditCardRequiredPlans: ['bundle2022', 'vpn2024'],
        ...overrides,
    },
    loading: false,
    fetchEligibleTrials: vi.fn(),
});

beforeEach(() => {
    vi.clearAllMocks();
    mockUseEligibleTrials.mockReturnValue(createEligibleTrialsMock());
});

describe('useShouldStartTrial', () => {
    it('returns true when the plan is trial-eligible and does not require a credit card', () => {
        const { result } = renderHook(() => useShouldStartTrial(PLANS.MAIL));

        expect(result.current).toBe(true);
    });

    it('returns false when the plan is trial-eligible but requires a credit card', () => {
        expect(renderHook(() => useShouldStartTrial(PLANS.VPN2024)).result.current).toBe(false);
        expect(renderHook(() => useShouldStartTrial(PLANS.BUNDLE)).result.current).toBe(false);
    });

    it('returns false when the plan is not trial-eligible', () => {
        mockUseEligibleTrials.mockReturnValue(createEligibleTrialsMock({ trialPlans: [] }));

        const { result } = renderHook(() => useShouldStartTrial(PLANS.MAIL));

        expect(result.current).toBe(false);
    });
});
