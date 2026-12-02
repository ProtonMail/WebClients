import { fireEvent, render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useMember } from '@proton/account/member/hook';
import { useOrganization } from '@proton/account/organization/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getTestPlans } from '@proton/payments/testing/data-plans';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { buildUser } from '@proton/shared/testing/buildUser';
import { useFlag } from '@proton/unleash/useFlag';

import useAssistantFeatureEnabled from '../../../../hooks/assistant/useAssistantFeatureEnabled';
import useAssistantSubscriptionStatus from '../../../../hooks/assistant/useAssistantSubscriptionStatus';
import AssistantToggle from './AssistantToggle';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: vi.fn() }));
vi.mock('@proton/account/member/hook', () => ({ useMember: vi.fn() }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('@proton/account/plans/hooks', () => ({ usePlans: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({ useSubscriptionModal: vi.fn() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));
vi.mock('../../../../hooks/assistant/useAssistantFeatureEnabled', () => ({ default: vi.fn() }));
vi.mock('../../../../hooks/assistant/useAssistantSubscriptionStatus', () => ({ default: vi.fn() }));

const openSubscriptionModal = vi.fn();

const renderToggle = ({
    plans,
    organizationPlan,
    scribeToLumo = false,
}: {
    plans: PLANS[];
    organizationPlan: PLANS;
    scribeToLumo?: boolean;
}) => {
    vi.mocked(useAllSubscriptions).mockReturnValue([plans.map((plan) => buildSubscription(plan)), false]);
    vi.mocked(useOrganization).mockReturnValue([{ PlanName: organizationPlan } as OrganizationExtended, false]);
    vi.mocked(useMember).mockReturnValue([{ Self: 1, Subscriber: MEMBER_SUBSCRIBER.PAYER } as Member, false]);
    vi.mocked(usePlans).mockReturnValue([{ plans: getTestPlans('EUR'), freePlan: {} } as any, false]);
    vi.mocked(useUser).mockReturnValue([buildUser({ isAdmin: true, isPaid: true }), false]);
    vi.mocked(useSubscriptionModal).mockReturnValue([openSubscriptionModal, false] as any);
    vi.mocked(useFlag).mockImplementation((flag) => flag === 'ScribeToLumo' && scribeToLumo);
    vi.mocked(useAssistantFeatureEnabled).mockReturnValue({ enabled: true, paymentsEnabled: true });
    vi.mocked(useAssistantSubscriptionStatus).mockReturnValue({ trialStatus: 'trial-not-started' } as any);

    return render(<AssistantToggle />);
};

describe('AssistantToggle', () => {
    beforeEach(() => {
        openSubscriptionModal.mockClear();
    });

    it('offers Scribe seats on the plan of a Mail Professional organization', () => {
        renderToggle({ plans: [PLANS.MAIL_PRO], organizationPlan: PLANS.MAIL_PRO });

        fireEvent.click(screen.getByRole('button', { name: 'Buy now' }));

        expect(openSubscriptionModal).toHaveBeenCalledTimes(1);
        expect(openSubscriptionModal.mock.calls[0][0].planIDs).toEqual({ [PLANS.MAIL_PRO]: 1 });
    });

    it.each([
        { name: 'Lumo Plus first', plans: [PLANS.LUMO, PLANS.MAIL] },
        { name: 'Mail Plus first', plans: [PLANS.MAIL, PLANS.LUMO] },
    ])('shows nothing to a Mail Plus and Lumo Plus subscriber ($name)', ({ plans }) => {
        const { container } = renderToggle({ plans, organizationPlan: PLANS.MAIL });

        expect(container).toBeEmptyDOMElement();
    });

    it('shows nothing when no subscription supports the Scribe add-on', () => {
        const { container } = renderToggle({ plans: [PLANS.LUMO, PLANS.DRIVE_1TB], organizationPlan: PLANS.LUMO });

        expect(container).toBeEmptyDOMElement();
    });

    it('shows nothing to a Duo subscriber, who has the writing assistant included', () => {
        const { container } = renderToggle({ plans: [PLANS.DUO], organizationPlan: PLANS.DUO });

        expect(container).toBeEmptyDOMElement();
    });

    it('shows nothing with ScribeToLumo on', () => {
        const { container } = renderToggle({
            plans: [PLANS.MAIL_PRO],
            organizationPlan: PLANS.MAIL_PRO,
            scribeToLumo: true,
        });

        expect(container).toBeEmptyDOMElement();
    });
});
