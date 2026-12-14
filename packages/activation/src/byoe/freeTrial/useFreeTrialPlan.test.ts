import { renderHook } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import { usePlans } from '@proton/account/plans/hooks';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, PLANS } from '@proton/payments/core/constants';

import { useFreeTrialPlan } from './useFreeTrialPlan';

vi.mock('@proton/account/plans/hooks');
vi.mock('@proton/payments-hooks/ui/hooks/usePreferredPlansMap');

const mockUsePlans = usePlans as MockedFunction<any>;
const mockUsePreferredPlansMap = usePreferredPlansMap as MockedFunction<any>;

describe('useFreeTrialPlan', () => {
    it('should price the trial in the preferred currency and read the limits from the plans', () => {
        mockUsePreferredPlansMap.mockReturnValue({
            preferredCurrency: 'CHF',
            plansMap: {
                [PLANS.MAIL]: { Pricing: { [CYCLE.MONTHLY]: 499 }, MaxSpace: 16106127360, MaxAddresses: 10 },
            },
        });
        mockUsePlans.mockReturnValue([{ freePlan: { MaxBaseSpace: 1073741824, MaxSpace: 2684354560 } }, false]);

        const { result } = renderHook(() => useFreeTrialPlan());

        expect(result.current).toEqual({
            currency: 'CHF',
            todayPrice: expect.stringContaining('0'),
            monthlyPrice: expect.stringContaining('4.99'),
            plusStorageBytes: 16106127360,
            plusAddresses: 10,
            freeStorageBytes: 1073741824,
        });
        expect(result.current.todayPrice).toContain('CHF');
        expect(result.current.monthlyPrice).toContain('CHF');
    });

    it('should not know the monthly price and limits while the plans are loading', () => {
        mockUsePreferredPlansMap.mockReturnValue({ preferredCurrency: 'EUR', plansMap: {} });
        mockUsePlans.mockReturnValue([undefined, true]);

        const { result } = renderHook(() => useFreeTrialPlan());

        expect(result.current.monthlyPrice).toBeUndefined();
        expect(result.current.plusStorageBytes).toBeUndefined();
        expect(result.current.plusAddresses).toBeUndefined();
    });
});
