import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { PLANS } from '@proton/payments/core/constants';
import { sizeUnits } from '@proton/shared/lib/helpers/size';

import SetupOrganizationModal from './SetupOrganizationModal';

vi.mock('@proton/atoms/Portal/Portal');
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementChecksForOrgAndUser: vi.fn() }));
vi.mock('@proton/account/subscription/hooks', () => ({ useSubscription: vi.fn() }));
vi.mock('@proton/account/members/hooks', () => ({
    useMembers: () => [[{ Self: 1, MaxSpace: 6 * sizeUnits.GB, UsedSpace: 0 }], false],
}));
vi.mock('@proton/account/organization/hooks', () => ({
    useOrganization: () => [
        { RequiresKey: 0, MaxMembers: 10, MaxSpace: 6 * sizeUnits.GB, AssignedSpace: 6 * sizeUnits.GB },
    ],
}));
vi.mock('@proton/account/organization/actions', () => ({
    resetSelfVpnConnections: vi.fn(),
    updateOrganizationName: vi.fn(),
    setSelfQuota: vi.fn(),
}));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: () => () => Promise.resolve() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/app-context/useSilentApi', () => ({ useSilentApi: () => vi.fn() }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => vi.fn() }));

const mockEntitlements = (hasExternalManagedMembers: boolean, loading = false) =>
    vi
        .mocked(useEntitlementChecksForOrgAndUser)
        .mockReturnValue([{ hasExternalManagedMembers }, loading] as unknown as ReturnType<
            typeof useEntitlementChecksForOrgAndUser
        >);

const renderAndSubmitName = () => {
    const onClose = vi.fn();
    render(<SetupOrganizationModal open onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Organization name'), { target: { value: 'Org' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    return { onClose };
};

describe('SetupOrganizationModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useSubscription).mockReturnValue([
            { Plans: [{ Name: PLANS.MAIL_BUSINESS }] },
        ] as unknown as ReturnType<typeof useSubscription>);
    });

    it('skips the storage step for organizations with external managed members', async () => {
        mockEntitlements(true);
        vi.mocked(useSubscription).mockReturnValue([{ Plans: [{ Name: PLANS.PASS_BASIC }] }] as unknown as ReturnType<
            typeof useSubscription
        >);

        const { onClose } = renderAndSubmitName();

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(screen.queryByText('Allocate storage')).not.toBeInTheDocument();
    });

    it('shows the storage step otherwise', async () => {
        mockEntitlements(false);

        const { onClose } = renderAndSubmitName();

        expect(await screen.findByText('Allocate storage')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('cannot be submitted while entitlements load', () => {
        mockEntitlements(false, true);

        render(<SetupOrganizationModal open onClose={vi.fn()} />);

        expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();
    });
});
