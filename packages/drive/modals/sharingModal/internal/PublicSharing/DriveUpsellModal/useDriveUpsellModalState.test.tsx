import { render, renderHook } from '@testing-library/react';

import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { PLANS } from '@proton/payments/core/constants';
import type { Currency, PaymentStatus } from '@proton/payments/core/interface';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import { useDriveUpsellModalState } from './useDriveUpsellModalState';

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/account/plans/hooks', () => ({ usePlans: vi.fn() }));
vi.mock('@proton/account/paymentStatus/hooks', () => ({ usePaymentStatus: vi.fn() }));
vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: () => [[], false] }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalogWhen: () => ({ entitlementCatalog: undefined, isLoading: false }),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));

const buildPlan = (Name: PLANS, Currency: Currency, yearlyPrice: number) =>
    ({ Name, Currency, DefaultPricing: { 1: yearlyPrice, 12: yearlyPrice } }) as unknown as Plan;

const setup = ({ user, countryCode, plans }: { user: Partial<UserModel>; countryCode: string; plans: Plan[] }) => {
    vi.mocked(useUser).mockReturnValue([user as UserModel, false]);
    vi.mocked(usePlans).mockReturnValue([{ plans, freePlan: FREE_PLAN }, false]);
    vi.mocked(usePaymentStatus).mockReturnValue([
        { CountryCode: countryCode, VendorStates: {} } as unknown as PaymentStatus,
        false,
    ]);

    const { result } = renderHook(() =>
        useDriveUpsellModalState({
            titleModal: 'title',
            description: 'description',
            illustration: 'illustration.svg',
            open: true,
            onClose: vi.fn(),
            onExit: vi.fn(),
        })
    );

    return render(<>{result.current.footerTextModal}</>).container.textContent?.replaceAll('\u00a0', ' ');
};

const freeUserWithUsdAccount: Partial<UserModel> = { isFree: true, isPaid: false, Currency: 'USD', Credit: 0 };

describe('useDriveUpsellModalState', () => {
    it.each([
        {
            scenario: 'Drive Plus in the regional currency of the payment status, not the account currency',
            user: freeUserWithUsdAccount,
            countryCode: 'GB',
            plans: [
                buildPlan(PLANS.DRIVE, 'USD', 4788),
                buildPlan(PLANS.DRIVE, 'EUR', 4668),
                buildPlan(PLANS.DRIVE, 'GBP', 4188),
            ],
            expectedFooter: 'Plans starting from £3.49/month',
        },
        {
            scenario: 'Drive Plus in the fallback currency with its own price when the plan has no regional price',
            user: freeUserWithUsdAccount,
            countryCode: 'GB',
            plans: [
                buildPlan(PLANS.BUNDLE, 'GBP', 11988),
                buildPlan(PLANS.DRIVE, 'USD', 4788),
                buildPlan(PLANS.DRIVE, 'EUR', 4668),
            ],
            expectedFooter: 'Plans starting from 3.89 €/month',
        },
        {
            scenario: 'Proton Unlimited for a paid user in the account currency',
            user: { isFree: false, isPaid: true, Currency: 'CHF', Credit: 0 } satisfies Partial<UserModel>,
            countryCode: 'CH',
            plans: [
                buildPlan(PLANS.DRIVE, 'CHF', 4788),
                buildPlan(PLANS.BUNDLE, 'USD', 11988),
                buildPlan(PLANS.BUNDLE, 'CHF', 10788),
            ],
            expectedFooter: 'Plans starting from CHF 8.99/month',
        },
    ])('prices $scenario', ({ user, countryCode, plans, expectedFooter }) => {
        expect(setup({ user, countryCode, plans })).toBe(expectedFooter);
    });
});
