import { renderHook } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, PLANS } from '@proton/payments/core/constants';

import { useFreeTrialPlan } from './useFreeTrialPlan';

vi.mock('@proton/payments-hooks/ui/hooks/usePreferredPlansMap');

const mockUsePreferredPlansMap = usePreferredPlansMap as MockedFunction<any>;

describe('useFreeTrialPlan', () => {
    it('prices the trial in the preferred currency', () => {
        mockUsePreferredPlansMap.mockReturnValue({
            preferredCurrency: 'CHF',
            plansMap: {
                [PLANS.MAIL]: { Pricing: { [CYCLE.MONTHLY]: 499 } },
            },
        });

        const { result } = renderHook(() => useFreeTrialPlan());

        expect(result.current).toEqual({
            currency: 'CHF',
            todayPrice: expect.stringContaining('0'),
            monthlyPrice: expect.stringContaining('4.99'),
        });
        expect(result.current.todayPrice).toContain('CHF');
        expect(result.current.monthlyPrice).toContain('CHF');
    });

    it('does not show the monthly price before the plan loads', () => {
        mockUsePreferredPlansMap.mockReturnValue({ preferredCurrency: 'EUR', plansMap: {} });

        const { result } = renderHook(() => useFreeTrialPlan());

        expect(result.current.monthlyPrice).toBeUndefined();
    });
});
