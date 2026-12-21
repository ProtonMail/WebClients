import { renderHook } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import useBYOEFeatureStatus from '@proton/byoe/src/hooks/useBYOEFeatureStatus';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

import { useBYOEFreeTrial } from './useBYOEFreeTrial';

vi.mock('@proton/byoe/src/hooks/useBYOEFeatureStatus');
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/unleash/useVariant');

const mockUseBYOEFeatureStatus = useBYOEFeatureStatus as MockedFunction<any>;
const mockUseFlag = useFlag as MockedFunction<any>;
const mockUseVariant = useVariant as MockedFunction<any>;

beforeEach(() => {
    mockUseVariant.mockReturnValue({ name: 'disabled' });
});

describe('useBYOEFreeTrial', () => {
    it.each([
        { hasAccessToBYOE: true, isFlagEnabled: true, expected: true },
        { hasAccessToBYOE: true, isFlagEnabled: false, expected: false },
        { hasAccessToBYOE: false, isFlagEnabled: true, expected: false },
        { hasAccessToBYOE: false, isFlagEnabled: false, expected: false },
    ])(
        'should return $expected with BYOE access $hasAccessToBYOE and flag $isFlagEnabled',
        ({ hasAccessToBYOE, isFlagEnabled, expected }) => {
            mockUseBYOEFeatureStatus.mockReturnValue([hasAccessToBYOE, false]);
            mockUseFlag.mockImplementation((flag: string) => flag === 'BYOEFreeTrial' && isFlagEnabled);

            const { result } = renderHook(() => useBYOEFreeTrial());

            expect(result.current.isFreeTrialAvailable).toBe(expected);
        }
    );

    it.each([
        { variant: 'Card', expected: 'card' },
        { variant: 'Cardless', expected: 'cardless' },
        { variant: 'disabled', expected: 'card' },
        { variant: undefined, expected: 'card' },
    ])('should pick the $expected version for the variant $variant', ({ variant, expected }) => {
        mockUseBYOEFeatureStatus.mockReturnValue([true, false]);
        mockUseFlag.mockReturnValue(true);
        mockUseVariant.mockReturnValue({ name: variant });

        const { result } = renderHook(() => useBYOEFreeTrial());

        expect(result.current.version).toBe(expected);
    });
});
