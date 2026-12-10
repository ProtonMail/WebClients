import { render, within } from '@testing-library/react';

import { getOptimisticCheckResult } from '@proton/payments/core/checkout';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { Plan, PlansMap } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';

import { PlanCardSelector } from './PlanCardSelector';
import type { SubscriptionDataCycleMapping } from './helper';
import type { PlanCard } from './interface';

const onSelect = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
});

const passPlan: Plan = {
    ID: 'id-123',
    ParentMetaPlanID: '123',
    Type: 1,
    Name: PLANS.PASS,
    Title: 'Pass Plus',
    MaxDomains: 0,
    MaxAddresses: 0,
    MaxCalendars: 0,
    MaxSpace: 0,
    MaxMembers: 0,
    MaxVPN: 0,
    MaxTier: 0,
    Services: 8,
    Features: 0,
    State: 1,
    Pricing: {
        '1': 499,
        '12': 4788,
        '24': 7176,
    },
    DefaultPricing: {
        '1': 499,
        '12': 4788,
        '24': 7176,
    },
    PeriodEnd: {
        '1': 1678452604,
        '12': 1707569404,
        '24': 1739191804,
    },
    Currency: 'CHF',
    Quantity: 1,
    Offers: {},
    Cycle: 1,
    Amount: 499,
};

const defaultPlansMap: PlansMap = {
    [PLANS.PASS]: passPlan,
};

const defaultPlanCards: PlanCard[] = [
    {
        plan: PLANS.PASS,
        subsection: null,
        type: 'best',
        guarantee: true,
    },
];

const b2bPlansMap: PlansMap = {
    [PLANS.PASS_PRO]: { ...passPlan, ID: 'id-pass-pro', Name: PLANS.PASS_PRO, Title: 'Pass Essentials' },
    [PLANS.PASS_BUSINESS]: { ...passPlan, ID: 'id-pass-business', Name: PLANS.PASS_BUSINESS, Title: 'Pass Business' },
};

const b2bPlanCards: PlanCard[] = [
    { plan: PLANS.PASS_PRO, subsection: null, type: 'standard', guarantee: true },
    { plan: PLANS.PASS_BUSINESS, subsection: null, type: 'best', guarantee: true },
];

const getCardMapping = (plan: PLANS.PASS_PRO | PLANS.PASS_BUSINESS, subscriptionMode: SubscriptionMode) => {
    const planIDs = { [plan]: 1 };
    const checkResult = {
        ...getOptimisticCheckResult({ plansMap: b2bPlansMap, planIDs, cycle: CYCLE.MONTHLY, currency: 'CHF' }),
        SubscriptionMode: subscriptionMode,
    };
    return { [CYCLE.MONTHLY]: { planIDs, cycle: CYCLE.MONTHLY, currency: 'CHF', checkResult } };
};

const renderB2BCards = (subscriptionDataCycleMapping: SubscriptionDataCycleMapping) =>
    render(
        <PlanCardSelector
            subscriptionDataCycleMapping={subscriptionDataCycleMapping}
            audience={Audience.B2B}
            cycle={CYCLE.MONTHLY}
            currency="CHF"
            selectedPlanName={PLANS.PASS_PRO}
            onSelect={onSelect}
            plansMap={b2bPlansMap}
            planCards={b2bPlanCards}
        />
    );

const getCard = (container: HTMLElement, title: string) =>
    within(container).getByText(title).closest<HTMLElement>('[aria-pressed]')!;

describe('trial text', () => {
    it('shows the trial text on each card whose check result is a trial', () => {
        const { container, getAllByText } = renderB2BCards({
            [PLANS.PASS_PRO]: getCardMapping(PLANS.PASS_PRO, SubscriptionMode.Trial),
            [PLANS.PASS_BUSINESS]: getCardMapping(PLANS.PASS_BUSINESS, SubscriptionMode.Trial),
        } as SubscriptionDataCycleMapping);

        expect(getAllByText('Try it free for 14 days')).toHaveLength(2);
        expect(within(getCard(container, 'Pass Essentials')).getByText('Try it free for 14 days')).toBeInTheDocument();
        expect(within(getCard(container, 'Pass Business')).getByText('Try it free for 14 days')).toBeInTheDocument();
    });

    it('hides the trial text on a card whose check result is not a trial', () => {
        const { container } = renderB2BCards({
            [PLANS.PASS_PRO]: getCardMapping(PLANS.PASS_PRO, SubscriptionMode.Regular),
            [PLANS.PASS_BUSINESS]: getCardMapping(PLANS.PASS_BUSINESS, SubscriptionMode.Trial),
        } as SubscriptionDataCycleMapping);

        expect(within(getCard(container, 'Pass Essentials')).queryByText('Try it free for 14 days')).toBeNull();
        expect(within(getCard(container, 'Pass Business')).getByText('Try it free for 14 days')).toBeInTheDocument();
    });

    it('hides the trial text on cards without a check result', () => {
        const { queryByText } = renderB2BCards({});

        expect(queryByText('Try it free for 14 days')).toBeNull();
    });
});

it('should render', () => {
    const { container } = render(
        <PlanCardSelector
            subscriptionDataCycleMapping={{}}
            cycle={CYCLE.MONTHLY}
            currency="CHF"
            selectedPlanName={PLANS.PASS}
            onSelect={onSelect}
            plansMap={defaultPlansMap}
            planCards={defaultPlanCards}
        />
    );

    expect(container).toBeInTheDocument();
});

it('should display the discount price comparing against the monthly price', () => {
    const { container } = render(
        <PlanCardSelector
            subscriptionDataCycleMapping={{}}
            cycle={CYCLE.YEARLY}
            currency="CHF"
            selectedPlanName={PLANS.PASS}
            onSelect={onSelect}
            plansMap={defaultPlansMap}
            planCards={defaultPlanCards}
        />
    );

    expect(container).toHaveTextContent('CHF 3.99');
    expect(container.querySelector('.text-strike')).toHaveTextContent('CHF 4.99');
    expect(container).toHaveTextContent('− 20%');
});

it('should display the discount price against the same cycle if it is discounted', () => {
    const plansMap: PlansMap = {
        ...defaultPlansMap,
        [PLANS.PASS]: {
            ...passPlan,
            Pricing: {
                '1': 499,
                '12': 1200,
                '24': 7176,
            },
        } as any,
    };

    const { container } = render(
        <PlanCardSelector
            subscriptionDataCycleMapping={{}}
            cycle={CYCLE.YEARLY}
            currency="CHF"
            selectedPlanName={PLANS.PASS}
            onSelect={onSelect}
            plansMap={plansMap}
            planCards={defaultPlanCards}
        />
    );

    expect(container).toHaveTextContent('CHF 1');
    expect(container.querySelector('.text-strike')).toHaveTextContent('CHF 4.99');
    expect(container).toHaveTextContent('− 80%');
});
