import { render, screen } from '@testing-library/react';
import { createLocation } from 'history';

import { PLANS } from '@proton/payments/core/constants';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { getTestPlansMap } from '@proton/payments/testing/data-plans';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { MailFeatureFlag } from '@proton/unleash/Flags';

import { getSignupParameters } from '../signupParameters';
import { getMailConfiguration } from './configuration';

const mockIsEnabled = vi.fn();
vi.mock('@proton/unleash/standaloneClient', () => ({
    getStandaloneUnleashClient: () => ({ isEnabled: mockIsEnabled }),
}));

const trialTooltipLabel = 'More info: Add-on with free trial';

const renderPorkbunCard = (plan: PLANS, isNewB2BPlanEnabled: boolean) => {
    const signupParameters = getSignupParameters({
        partner: 'porkbun',
        visionarySignupEnabled: false,
        location: createLocation('/partner/porkbun/signup?email=a@b.c&token=x'),
    });
    const { planCards } = getMailConfiguration({
        freePlan: FREE_PLAN,
        audience: Audience.B2B,
        plan: undefined,
        plansMap: getTestPlansMap('USD'),
        signupParameters,
        isLargeViewport: true,
        planParameters: undefined,
        canUseBYOE: false,
        isNewB2BPlanEnabled,
    });
    const card = planCards[Audience.B2B].find((card) => card.plan === plan);

    render(<>{card?.subsection}</>);
};

describe('getMailConfiguration for the Porkbun signup', () => {
    describe('ScribeToLumo on', () => {
        beforeEach(() => {
            mockIsEnabled.mockImplementation((flag: string) => flag === MailFeatureFlag.ScribeToLumo);
        });

        it.each([
            [PLANS.MAIL_PRO, true],
            [PLANS.MAIL_BUSINESS, false],
            [PLANS.BUNDLE_PRO_2024, true],
        ])('lists no writing assistant on the %s card', (plan, isNewB2BPlanEnabled) => {
            renderPorkbunCard(plan, isNewB2BPlanEnabled);

            expect(screen.getByText('Secure personal and shared calendar')).toBeInTheDocument();
            expect(screen.queryByText(/writing assistant/)).not.toBeInTheDocument();
        });

        it('lists the Lumo writing assistant on the Workspace Premium card without a free trial', () => {
            renderPorkbunCard(PLANS.BUNDLE_BIZ_2025, true);

            expect(screen.getByText('Lumo writing assistant')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: trialTooltipLabel })).not.toBeInTheDocument();
        });
    });

    describe('ScribeToLumo off', () => {
        beforeEach(() => {
            mockIsEnabled.mockReturnValue(false);
        });

        it.each([
            [PLANS.MAIL_PRO, true],
            [PLANS.MAIL_BUSINESS, false],
            [PLANS.BUNDLE_PRO_2024, true],
            [PLANS.BUNDLE_BIZ_2025, true],
        ])('lists the Scribe writing assistant with a free trial on the %s card', (plan, isNewB2BPlanEnabled) => {
            renderPorkbunCard(plan, isNewB2BPlanEnabled);

            expect(screen.getByText('Proton Scribe writing assistant')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: trialTooltipLabel })).toBeInTheDocument();
        });
    });
});
