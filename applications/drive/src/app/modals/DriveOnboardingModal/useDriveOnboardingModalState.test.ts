import { renderHook } from '@testing-library/react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { B2BInviteStep } from './steps/B2BInviteStep';
import { useDriveOnboardingModalState } from './useDriveOnboardingModalState';

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementChecksForOrgAndUser: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/account/welcomeFlags', () => ({ useWelcomeFlags: () => ({ setDone: vi.fn() }) }));
vi.mock('../../legacy/components/onboarding/useOnboarding', () => ({
    useOnboarding: () => ({ isLoading: false, hasPendingExternalInvitations: false }),
}));
vi.mock('../../legacy/hooks/drive/useDesktopDownloads', () => ({
    useDesktopDownloads: () => ({ downloads: [], isLoading: false }),
}));
vi.mock('../../utils/telemetry', async () => ({
    ...(await vi.importActual('../../utils/telemetry')),
    countActionWithTelemetry: vi.fn(),
}));

const mockAccount = ({
    isAdmin,
    isDriveB2B,
    isEntitlementsLoading = false,
}: {
    isAdmin: boolean;
    isDriveB2B: boolean;
    isEntitlementsLoading?: boolean;
}) => {
    vi.mocked(useUser).mockReturnValue([{ isAdmin } as UserModel, false]);
    vi.mocked(useEntitlementChecksForOrgAndUser).mockReturnValue([
        { isDriveB2B } as EntitlementChecksForOrgAndUser,
        isEntitlementsLoading,
    ]);
};

const renderModalState = () =>
    renderHook(() => useDriveOnboardingModalState({ open: false, onClose: vi.fn(), onExit: vi.fn() })).result;

const hasB2BInviteStep = () => renderModalState().current.steps.some(([Step]) => Step === B2BInviteStep);

describe('useDriveOnboardingModalState', () => {
    it('shows the invite step to admins of a business subscription with Drive', () => {
        mockAccount({ isAdmin: true, isDriveB2B: true });
        expect(hasB2BInviteStep()).toBe(true);
    });

    it.each([
        { isAdmin: false, isDriveB2B: true },
        { isAdmin: true, isDriveB2B: false },
    ])('hides the invite step when isAdmin is $isAdmin and isDriveB2B is $isDriveB2B', (account) => {
        mockAccount(account);
        expect(hasB2BInviteStep()).toBe(false);
    });

    it('stays loading while the entitlements load', () => {
        mockAccount({ isAdmin: true, isDriveB2B: false, isEntitlementsLoading: true });
        expect(renderModalState().current.isLoading).toBe(true);
    });
});
