import type { ReactNode, Ref } from 'react';

import { render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useSubscriptionForApp } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { prodCatalogGrantsForTesting } from '@proton/payments/testing/prodCatalogGrantsForTesting';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { UserLockedFlags, type UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import StorageLimitTopBanner from './StorageLimitTopBanner';

vi.mock('react-router-dom', () => ({
    useLocation: vi.fn().mockReturnValue({ pathname: '' }),
}));

vi.mock('../../components/link/AppLink', async () => {
    const { forwardRef } = await vi.importActual<any>('react');
    return {
        __esModule: true,
        default: forwardRef(({ to, children }: { to: string; children: ReactNode }, ref: Ref<HTMLAnchorElement>) => (
            <a ref={ref} href={to}>
                {children}
            </a>
        )),
    };
});

vi.mock('@proton/account/user/hooks');
const mockedUser = useUser as Mock;

vi.mock('@proton/payments-hooks/ui/hooks/useSubscriptionForApp');
const mockedSub = useSubscriptionForApp as Mock;

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalog: vi.fn(),
}));

vi.mock('@proton/app-context/useConfig');
const mockConfig = useConfig as Mock;

vi.mock('@proton/account/userPermissions/hooks', async () => ({
    ...(await vi.importActual('@proton/account/userPermissions/hooks')),
    useCanUpdateBilling: vi.fn().mockReturnValue([false, false]),
}));

// LockedStateTopBanner (rendered for lock-state banners) resolves its upgrade path through
// useUpgradePath, which reads previousSubscription via useGetPreviousSubscription + useStore. This
// test renders without a Redux Provider, so stub both rather than wire up a store.
vi.mock('@proton/account/previousSubscription/hooks', () => ({
    useGetPreviousSubscription: vi.fn().mockReturnValue(vi.fn().mockResolvedValue(undefined)),
}));

vi.mock('@proton/redux-shared-store/sharedProvider', async () => ({
    ...(await vi.importActual('@proton/redux-shared-store/sharedProvider')),
    useStore: () => ({ getState: () => ({ previousSubscription: { value: undefined } }) }),
}));

const userWithNearFullPooledStorage: Partial<UserModel> = {
    MaxSpace: 1000,
    UsedSpace: 990,
    ProductUsedSpace: {
        Calendar: 0,
        Contact: 0,
        Drive: 0,
        Mail: 0,
        Pass: 0,
    },
};
const userWithFullPooledStorage: Partial<UserModel> = {
    ...userWithNearFullPooledStorage,
    UsedSpace: 1000,
};

const userWithNearFullMailSplitStorage: Partial<UserModel> = {
    MaxBaseSpace: 1000,
    UsedBaseSpace: 990,
};
const userWithFullMailSplitStorage: Partial<UserModel> = {
    ...userWithNearFullMailSplitStorage,
    UsedBaseSpace: 1000,
};

const userWithNearFullDriveSplitStorage: Partial<UserModel> = {
    MaxBaseSpace: 1000,
    MaxDriveSpace: 1000,
    UsedDriveSpace: 990,
};
const userWithFullDriveSplitStorage: Partial<UserModel> = {
    ...userWithNearFullDriveSplitStorage,
    UsedDriveSpace: 1000,
};

const userWithNearFullBothSplitStorage: Partial<UserModel> = {
    MaxBaseSpace: 1000,
    MaxDriveSpace: 1000,
    UsedBaseSpace: 990,
    UsedDriveSpace: 990,
};
const userWithFullBothSplitStorage: Partial<UserModel> = {
    ...userWithNearFullBothSplitStorage,
    UsedBaseSpace: 1000,
    UsedDriveSpace: 1000,
};

describe('StorageLimitTopBanner', () => {
    describe('User with pooled storage', () => {
        describe('Near full', () => {
            it('Should show the nearly full banner on Mail', () => {
                mockedUser.mockReturnValue([userWithNearFullPooledStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-mail" />);
                const banner = screen.getByTestId('storage-banner:pooled-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your storage is 99% full. To continue using Proton products, free up space or'
                );
            });

            it('Should show the nearly full banner on Drive', () => {
                mockedUser.mockReturnValue([userWithNearFullPooledStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-drive" />);
                const banner = screen.getByTestId('storage-banner:pooled-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your storage is 99% full. To continue using Proton products, free up space or'
                );
            });
        });

        describe('Full', () => {
            it('Should show the full banner on Mail', () => {
                mockedUser.mockReturnValue([userWithFullPooledStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-mail" />);
                const banner = screen.getByTestId('storage-banner:pooled-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your storage is full. To continue using Proton products, free up space or'
                );
            });

            it('Should show the full banner on Drive', () => {
                mockedUser.mockReturnValue([userWithFullPooledStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-drive" />);
                const banner = screen.getByTestId('storage-banner:pooled-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your storage is full. To continue using Proton products, free up space or'
                );
            });
        });
    });

    describe('User with split storage', () => {
        describe('Near full', () => {
            it('Should show the nearly full banner when Mail storage is nearly full in Mail app', () => {
                mockedUser.mockReturnValue([userWithNearFullMailSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-mail" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Mail storage is 99% full. To send or receive emails, free up space or'
                );
            });

            it('Should show the nearly full banner when Mail storage is nearly full in Drive app', () => {
                mockedUser.mockReturnValue([userWithNearFullMailSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-drive" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Mail storage is 99% full. To send or receive emails, free up space or'
                );
            });

            it('Should show the nearly full banner when Drive storage is nearly full in Drive app', () => {
                mockedUser.mockReturnValue([userWithNearFullDriveSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-drive" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Drive storage is 99% full. To upload or sync files, free up space or'
                );
            });

            it('Should show the nearly full banner when Drive storage is nearly full in Mail app', () => {
                mockedUser.mockReturnValue([userWithNearFullDriveSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-mail" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Drive storage is 99% full. To upload or sync files, free up space or'
                );
            });

            describe('User with both storage nearly full', () => {
                it('Should show the nearly full banner when both storage are nearly full in Mail app', () => {
                    mockedUser.mockReturnValue([userWithNearFullBothSplitStorage]);
                    mockedSub.mockReturnValue([]);
                    mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                    render(<StorageLimitTopBanner app="proton-mail" />);
                    const banner = screen.getByTestId('storage-banner:split-storage');
                    expect(banner).toBeInTheDocument();
                    expect(banner.innerHTML).toContain(
                        'Your storage is 99% full. To continue using Proton products, free up space or'
                    );
                });

                it('Should show the nearly full banner when both storage are nearly full in Drive app', () => {
                    mockedUser.mockReturnValue([userWithNearFullBothSplitStorage]);
                    mockedSub.mockReturnValue([]);
                    mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                    render(<StorageLimitTopBanner app="proton-drive" />);
                    const banner = screen.getByTestId('storage-banner:split-storage');
                    expect(banner).toBeInTheDocument();
                    expect(banner.innerHTML).toContain(
                        'Your storage is 99% full. To continue using Proton products, free up space or'
                    );
                });
            });
        });

        describe('Full', () => {
            it('Should show the full banner when Mail storage is full in Mail app', () => {
                mockedUser.mockReturnValue([userWithFullMailSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-mail" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Mail storage is full. To send or receive emails, free up space or'
                );
            });

            it('Should show the full banner when Mail storage is full in Drive app', () => {
                mockedUser.mockReturnValue([userWithFullMailSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-drive" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Mail storage is full. To send or receive emails, free up space or'
                );
            });

            it('Should show the full banner when Drive storage is nearly full in Drive app', () => {
                mockedUser.mockReturnValue([userWithFullDriveSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-drive" />);
                const banner = screen.getByTestId('storage-banner:split-storage');
                expect(banner).toBeInTheDocument();
                expect(banner.innerHTML).toContain(
                    'Your Drive storage is full. To upload or sync files, free up space or'
                );
            });

            it('Should show the full banner when Drive storage is nearly full in Mail app', () => {
                mockedUser.mockReturnValue([userWithFullDriveSplitStorage]);
                mockedSub.mockReturnValue([]);
                mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                render(<StorageLimitTopBanner app="proton-mail" />);
                const banner = screen.queryByTestId('storage-banner:split-storage');
                expect(banner).not.toBeInTheDocument();
            });

            describe('User with both storage full', () => {
                it('Should show the nearly full banner when both storage are nearly full in Mail app', () => {
                    mockedUser.mockReturnValue([userWithFullBothSplitStorage]);
                    mockedSub.mockReturnValue([]);
                    mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                    render(<StorageLimitTopBanner app="proton-mail" />);
                    const banner = screen.getByTestId('storage-banner:split-storage');
                    expect(banner).toBeInTheDocument();
                    expect(banner.innerHTML).toContain(
                        'Your storage is full. To continue using Proton products, free up space or'
                    );
                });

                it('Should show the nearly full banner when both storage are nearly full in Drive app', () => {
                    mockedUser.mockReturnValue([userWithFullBothSplitStorage]);
                    mockedSub.mockReturnValue([]);
                    mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

                    render(<StorageLimitTopBanner app="proton-drive" />);
                    const banner = screen.getByTestId('storage-banner:split-storage');
                    expect(banner).toBeInTheDocument();
                    expect(banner.innerHTML).toContain(
                        'Your storage is full. To continue using Proton products, free up space or'
                    );
                });
            });
        });
    });

    describe('User with lock state', () => {
        describe('Upgrade link', () => {
            const renderLockedBanner = ({
                appName,
                app,
                user,
                subscriptions,
            }: {
                appName: APP_NAMES;
                app: APP_NAMES;
                user: UserModel;
                subscriptions: Subscription[];
            }) => {
                mockConfig.mockReturnValue({ APP_NAME: appName });
                mockedUser.mockReturnValue([user]);
                vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
                render(<StorageLimitTopBanner app={app} />);
                return screen.getByRole('link', { name: 'upgrade for more storage' }).getAttribute('href');
            };

            const lockedPaidUser = buildUser({ LockedFlags: UserLockedFlags.BASE_STORAGE_EXCEEDED });
            const lockedFreeUser = buildUser({
                LockedFlags: UserLockedFlags.BASE_STORAGE_EXCEEDED,
                isFree: true,
                isPaid: false,
            });

            beforeEach(async () => {
                const actual = await vi.importActual<{ useSubscriptionForApp: typeof useSubscriptionForApp }>(
                    '@proton/payments-hooks/ui/hooks/useSubscriptionForApp'
                );
                mockedSub.mockImplementation(actual.useSubscriptionForApp);
                vi.mocked(useEntitlementCatalog).mockReturnValue([
                    buildEntitlementCatalog(prodCatalogGrantsForTesting),
                    false,
                ]);
            });

            it('preselects the plan of the only subscription', () => {
                const href = renderLockedBanner({
                    appName: 'proton-mail',
                    app: 'proton-mail',
                    user: lockedPaidUser,
                    subscriptions: [buildSubscription(PLANS.BUNDLE)],
                });

                expect(href).toBe(
                    '/mail/dashboard?target=compare&plan=bundle2022&ref=upsell_mail-modal-storage-percentage'
                );
            });

            it('preselects the plan of the subscription for the settings app the account app shows', () => {
                const href = renderLockedBanner({
                    appName: 'proton-account',
                    app: 'proton-mail',
                    user: lockedPaidUser,
                    subscriptions: [buildSubscription(PLANS.LUMO), buildSubscription(PLANS.MAIL)],
                });

                expect(href).toBe('/dashboard?target=compare&plan=mail2022');
            });

            it('preselects the plan of the subscription for the app among several subscriptions', () => {
                const href = renderLockedBanner({
                    appName: 'proton-mail',
                    app: 'proton-mail',
                    user: lockedPaidUser,
                    subscriptions: [buildSubscription(PLANS.LUMO), buildSubscription(PLANS.MAIL)],
                });

                expect(href).toBe(
                    '/mail/dashboard?target=compare&plan=mail2022&ref=upsell_mail-modal-storage-percentage'
                );
            });

            it('falls back to Mail Plus for a paid user who cannot read any subscription', () => {
                const href = renderLockedBanner({
                    appName: 'proton-mail',
                    app: 'proton-mail',
                    user: lockedPaidUser,
                    subscriptions: [],
                });

                expect(href).toBe(
                    '/mail/dashboard?target=compare&plan=mail2022&ref=upsell_mail-modal-storage-percentage'
                );
            });

            it('sends a free user to the upgrade page', () => {
                const href = renderLockedBanner({
                    appName: 'proton-mail',
                    app: 'proton-mail',
                    user: lockedFreeUser,
                    subscriptions: [],
                });

                expect(href).toBe('/mail/upgrade?plan=mail2022&ref=upsell_mail-modal-storage-percentage');
            });
        });

        it('Should show the lock state for base storage excess', () => {
            mockedUser.mockReturnValue([{ LockedFlags: UserLockedFlags.BASE_STORAGE_EXCEEDED }]);
            mockedSub.mockReturnValue([]);
            mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

            render(<StorageLimitTopBanner app="proton-mail" />);
            const banner = screen.getByTestId('storage-banner:lock-state');
            expect(banner).toBeInTheDocument();
            expect(banner.innerHTML).toContain(
                'Your Mail storage is full. To send or receive emails, free up space or'
            );
        });

        it('Should show the lock state for drive storage excess', () => {
            mockedUser.mockReturnValue([{ LockedFlags: UserLockedFlags.DRIVE_STORAGE_EXCEEDED }]);
            mockedSub.mockReturnValue([]);
            mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

            render(<StorageLimitTopBanner app="proton-mail" />);
            const banner = screen.getByTestId('storage-banner:lock-state');
            expect(banner).toBeInTheDocument();
            expect(banner.innerHTML).toContain('Your Drive storage is full. To upload or sync files, free up space or');
        });

        it('Should show the lock state for base storage excess', () => {
            mockedUser.mockReturnValue([{ LockedFlags: UserLockedFlags.STORAGE_EXCEEDED }]);
            mockedSub.mockReturnValue([]);
            mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

            render(<StorageLimitTopBanner app="proton-mail" />);
            const banner = screen.getByTestId('storage-banner:lock-state');
            expect(banner).toBeInTheDocument();
            expect(banner.innerHTML).toContain(
                'Your storage is full. To continue using Proton products, free up space or'
            );
        });

        it('Should show the lock state for org primary admin storage excess', () => {
            mockedUser.mockReturnValue([{ LockedFlags: UserLockedFlags.ORG_ISSUE_FOR_PRIMARY_ADMIN }]);
            mockedSub.mockReturnValue([]);
            mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

            render(<StorageLimitTopBanner app="proton-mail" />);
            const banner = screen.getByTestId('storage-banner:lock-state');
            expect(banner).toBeInTheDocument();
            expect(banner.innerHTML).toContain('Your subscription has ended.');
            expect(banner.innerHTML).toContain('and to avoid data loss.');
        });

        it('Should show the lock state for org member storage excess', () => {
            mockedUser.mockReturnValue([{ LockedFlags: UserLockedFlags.ORG_ISSUE_FOR_MEMBER }]);
            mockedSub.mockReturnValue([]);
            mockConfig.mockReturnValue({ APP_NAME: 'proton-account' });

            render(<StorageLimitTopBanner app="proton-mail" />);
            const banner = screen.getByTestId('storage-banner:lock-state');
            expect(banner).toBeInTheDocument();
            expect(banner.innerHTML).toContain(
                'Your account is at risk of deletion. To avoid data loss, ask your admin to upgrade.'
            );
        });
    });
});
