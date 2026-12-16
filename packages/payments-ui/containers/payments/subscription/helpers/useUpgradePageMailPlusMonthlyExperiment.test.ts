import { renderHook } from '@testing-library/react';

import { usePreviousSubscription } from '@proton/account/previousSubscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { COUPON_CODES, CYCLE } from '@proton/payments/core/constants';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

import { useUpgradePageMailPlusMonthlyExperiment } from './useUpgradePageMailPlusMonthlyExperiment';

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

vi.mock('@proton/unleash/useVariant', () => ({
    useVariant: vi.fn(),
}));

vi.mock('@proton/account/user/hooks', () => ({
    useUser: vi.fn(),
}));

vi.mock('@proton/account/previousSubscription/hooks', () => ({
    usePreviousSubscription: vi.fn(),
}));

const mockDesktop = { isElectronApp: false, isTauriApp: false };
vi.mock('@proton/shared/lib/helpers/desktop', () => ({
    get isElectronApp() {
        return mockDesktop.isElectronApp;
    },
    get isTauriApp() {
        return mockDesktop.isTauriApp;
    },
}));

const setup = ({
    isEnabled = true,
    variantName = 'MailPlusMonthlyFirst',
    isFree = true,
    hasHadSubscription = false,
    loadingPreviousSubscription = false,
    app = APPS.PROTONMAIL,
}: {
    isEnabled?: boolean;
    variantName?: string;
    isFree?: boolean;
    hasHadSubscription?: boolean;
    loadingPreviousSubscription?: boolean;
    app?: APP_NAMES;
} = {}) => {
    vi.mocked(useFlag).mockReturnValue(isEnabled);
    vi.mocked(useVariant).mockReturnValue({ name: variantName as any, enabled: isEnabled });
    vi.mocked(useUser).mockReturnValue([{ isFree } as any, false] as any);
    vi.mocked(usePreviousSubscription).mockReturnValue([
        { hasHadSubscription, previousSubscription: null } as any,
        loadingPreviousSubscription,
    ] as any);

    return renderHook(() =>
        useUpgradePageMailPlusMonthlyExperiment({
            app,
            linkPlan: undefined,
            linkCycle: undefined,
            initialAudience: Audience.B2C,
        })
    ).result.current;
};

beforeEach(() => {
    mockDesktop.isElectronApp = false;
    mockDesktop.isTauriApp = false;
});

describe('useUpgradePageMailPlusMonthlyExperiment', () => {
    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR])(
        'returns a config for a free user in MailPlusMonthlyFirst on the web in the %s dashboard',
        (app) => {
            expect(setup({ app })).toEqual({
                loading: false,
                config: {
                    recommendMailPlusMonthly: true,
                    promoCoupon: COUPON_CODES.TRYMAILPLUS0724,
                    initialCycle: CYCLE.MONTHLY,
                },
            });
        }
    );

    it.each([
        { name: 'the flag is off', args: { isEnabled: false } },
        { name: 'the variant is Control', args: { variantName: 'Control' } },
        { name: 'the variant is disabled', args: { variantName: 'disabled' } },
        {
            name: "the variant has an unknown name such as 'mailplusmonthlyfirst'",
            args: { variantName: 'mailplusmonthlyfirst' },
        },
        { name: 'the user is paid', args: { isFree: false } },
        { name: 'the page is in the Drive dashboard', args: { app: APPS.PROTONDRIVE } },
        { name: 'the page is in the Pass dashboard', args: { app: APPS.PROTONPASS } },
        { name: 'the page is in the VPN dashboard', args: { app: APPS.PROTONVPN_SETTINGS } },
        { name: 'the page is in the Account dashboard', args: { app: APPS.PROTONACCOUNT } },
    ])('returns no config and never waits when $name', ({ args }) => {
        expect(setup({ ...args, loadingPreviousSubscription: true })).toEqual({ loading: false, config: undefined });
    });

    it.each(['isElectronApp', 'isTauriApp'] as const)('returns no config in the desktop app (%s)', (key) => {
        mockDesktop[key] = true;
        expect(setup()).toEqual({ loading: false, config: undefined });
    });

    it('keeps a free user who had a subscription before in MailPlusMonthlyFirst without the promo', () => {
        expect(setup({ hasHadSubscription: true }).config).toEqual({
            recommendMailPlusMonthly: true,
            promoCoupon: undefined,
            initialCycle: CYCLE.MONTHLY,
        });
    });

    it('is loading in MailPlusMonthlyFirst while the previous subscription loads', () => {
        expect(setup({ loadingPreviousSubscription: true }).loading).toBe(true);
    });
});
