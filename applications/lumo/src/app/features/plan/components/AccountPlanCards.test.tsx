import { render, screen, within } from '@testing-library/react';

import type * as PlanTierCardModule from '@proton/lumo-plans/components/PlanTierCard';
import type { LumoSubscription } from '@proton/lumo-plans/lumoSubscription';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { useLumoPlanPurchase } from '@proton/lumo-plans/useLumoPlanPurchase';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';

import { AccountPlanCards } from './AccountPlanCards';

vi.mock('@proton/lumo-plans/useLumoPlanOptions', () => ({ useLumoPlanOptions: vi.fn() }));
vi.mock('@proton/lumo-plans/useLumoPlanPurchase', () => ({ useLumoPlanPurchase: vi.fn() }));
vi.mock('../../../upsells/providers/LumoUpsellModalProvider', () => ({
    useLumoUpsellModal: () => ({ openUpgrade: vi.fn(), openPurchaseWelcome: vi.fn() }),
}));
vi.mock('../../../upsells/components/B2BUpsellLink', () => ({ useLumoBusinessUrl: () => 'https://example.test' }));
vi.mock('@proton/components/components/link/SettingsLink', () => ({
    default: ({ children, path, ...props }: { children: React.ReactNode; path: string }) => (
        <a href={path} {...props}>
            {children}
        </a>
    ),
}));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementChecksForOrgAndUser: () => [{ quantityForMember: () => 0 }, false],
    useEntitlementCatalogWhen: () => ({ entitlementCatalog: undefined, isLoading: false }),
}));
vi.mock('../lumoIncludedFeatures', () => ({
    getLumoIncludedFeatures: () => [{ id: 'usage', icon: 'Gauge', text: 'Maximum usage' }],
}));
vi.mock('@proton/lumo-plans/components/PlanTierCard', async (importOriginal) => ({
    ...(await importOriginal<typeof PlanTierCardModule>()),
    PlanTierCard: ({ tier }: { tier: LumoTierPlan }) => <section aria-label={`${tier} card`} />,
    // The package resolves its own React copy, so its elements can't render inside this app's tree.
    PlanTierFeatureList: () => <ul />,
}));

const subscribe = (tier: LumoTierPlan, cycle: CYCLE): LumoSubscription => ({
    tier,
    subscription: buildLumoSubscription(tier, { Cycle: cycle }),
});

const renderCards = (current: LumoSubscription, upgrades: LumoTierPlan[]) => {
    vi.mocked(useLumoPlanOptions).mockReturnValue({
        isLoading: false,
        settingsCards: upgrades,
        recommended: undefined,
    } as unknown as ReturnType<typeof useLumoPlanOptions>);
    vi.mocked(useLumoPlanPurchase).mockReturnValue({
        current,
        upgrades,
        currency: 'USD',
        isLoading: false,
        hasError: false,
        canBuy: () => false,
        getPlan: () => undefined,
        getUpgradeCycle: () => undefined,
    } as unknown as ReturnType<typeof useLumoPlanPurchase>);

    render(<AccountPlanCards current={current} loading={null} />);
};

const subscriptionCard = () => {
    return within(screen.getByRole('heading', { name: 'Your plan' }).closest('section')!);
};

it('shows a yearly Ultra subscriber what their plan includes and offers business plans without calling it an upgrade', () => {
    renderCards(subscribe(PLANS.LUMO_ULTRA, CYCLE.YEARLY), []);

    expect(subscriptionCard().getByRole('heading', { name: 'Lumo Ultra' })).toBeVisible();
    expect(subscriptionCard().getByText('For coding and building')).toBeVisible();
    expect(subscriptionCard().getByText(/^Renews automatically on /)).toBeVisible();
    // Reinforces what the plan gives: the price and billing cadence stay in Proton Account.
    expect(subscriptionCard().queryByText(/Yearly|Monthly|\$/)).not.toBeInTheDocument();
    expect(subscriptionCard().getByText('Maximum usage')).toBeInTheDocument();
    expect(subscriptionCard().getByRole('link', { name: 'Manage subscription' })).toBeVisible();

    expect(screen.getByRole('heading', { name: 'Using Lumo for work?' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Upgrade your plan' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Lumo for business' })).toBeVisible();
    // Alone in its row, the business card spans it, with its features beside the pitch.
    const businessCard = screen.getByRole('heading', { name: 'Lumo for business' }).closest('section')!;
    expect(businessCard).toHaveClass('lumo-business-plan-card--wide');
    expect(businessCard.parentElement).toHaveClass('lumo-account-plan-cards__grid--single');
    expect(screen.getAllByRole('link', { name: 'Manage subscription' })).toHaveLength(1);
});

it('shows a yearly Plus subscriber their plan next to the Ultra upgrade', () => {
    renderCards(subscribe(PLANS.LUMO, CYCLE.YEARLY), [PLANS.LUMO_ULTRA]);

    expect(subscriptionCard().getByRole('heading', { name: 'Lumo Plus' })).toBeVisible();
    expect(subscriptionCard().getByText('Maximum usage')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Upgrade your plan' })).toBeVisible();
    expect(screen.getByRole('region', { name: `${PLANS.LUMO_ULTRA} card` })).toBeInTheDocument();
});

it('keeps the monthly subscriber on the "Your plan" cards, without a separate subscription card', () => {
    renderCards(subscribe(PLANS.LUMO_ULTRA, CYCLE.MONTHLY), []);

    expect(screen.getByRole('heading', { name: 'Your plan' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Lumo Ultra' })).not.toBeInTheDocument();
    // Two cards share the row: the business card keeps the plan card layout.
    expect(screen.getByRole('heading', { name: 'Lumo for business' }).closest('section')).not.toHaveClass(
        'lumo-business-plan-card--wide'
    );
    expect(screen.getByRole('link', { name: 'Manage subscription' })).toBeVisible();
});
