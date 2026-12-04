import { renderHook } from '@testing-library/react';

import { useOrganization } from '@proton/account/organization/hooks';
import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import { PLANS } from '@proton/payments/core/constants';
import type { PostSignupSurveyExperimentVariant } from '@proton/unleash/UnleashFeatureFlagsVariants';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

import { usePostSignupSurveyEligibility } from './usePostSignupSurveyEligibility';

vi.mock('@proton/account/organization/hooks');
vi.mock('@proton/account/welcomeFlags');
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/unleash/useVariant');

const mockUseOrganization = vi.mocked(useOrganization);
const mockUseWelcomeFlags = vi.mocked(useWelcomeFlags);
const mockUseFlag = vi.mocked(useFlag);
const mockUseVariant = vi.mocked(useVariant);

const setup = ({
    enabled = true,
    isReplay = false,
    planName,
    loading = false,
    variant = 'Treatment1',
}: {
    enabled?: boolean;
    isReplay?: boolean;
    planName?: PLANS;
    loading?: boolean;
    variant?: PostSignupSurveyExperimentVariant | 'disabled';
} = {}) => {
    mockUseFlag.mockReturnValue(enabled);
    mockUseVariant.mockReturnValue({ name: variant } as any);
    mockUseWelcomeFlags.mockReturnValue({ welcomeFlags: { isReplay } } as any);
    mockUseOrganization.mockReturnValue([planName ? { PlanName: planName } : undefined, loading] as any);

    return renderHook(() => usePostSignupSurveyEligibility()).result.current;
};

describe('usePostSignupSurveyEligibility', () => {
    it('is eligible for a B2C user without organization', () => {
        expect(setup()).toBe(true);
    });

    it('is eligible for a B2C organization such as Family', () => {
        expect(setup({ planName: PLANS.FAMILY })).toBe(true);
    });

    it('is not eligible when the feature flag is off', () => {
        expect(setup({ enabled: false })).toBe(false);
    });

    it.each<PostSignupSurveyExperimentVariant>(['Treatment2', 'Treatment3', 'Treatment4'])(
        'is not eligible in %s, its questions are in the onboarding',
        (variant) => {
            expect(setup({ variant })).toBe(false);
        }
    );

    it('is not eligible in the Control group', () => {
        expect(setup({ variant: 'Control' })).toBe(false);
    });

    it('is not eligible when the experiment is disabled', () => {
        expect(setup({ variant: 'disabled' })).toBe(false);
    });

    it('is not eligible on an onboarding replay', () => {
        expect(setup({ isReplay: true })).toBe(false);
    });

    it('is not eligible while the organization is loading', () => {
        expect(setup({ loading: true })).toBe(false);
    });

    it.each([PLANS.BUNDLE_PRO, PLANS.MAIL_PRO, PLANS.MAIL_BUSINESS])(
        'is not eligible for the B2B plan %s',
        (planName) => {
            expect(setup({ planName })).toBe(false);
        }
    );
});
