import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useMembers } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { getUsersPageAvailability } from '@proton/console/organization/getUsersPageAvailability';
import { useApiUsageMembers } from '@proton/lumo-usage/useApiUsageMembers';
import { useMembersLumoApi } from '@proton/lumo-usage/useMembersLumoApi';
import { APPS, MEMBER_ROLE } from '@proton/shared/lib/constants';
import { MEMBER_STATE } from '@proton/shared/lib/interfaces/Member';

import ApiMembersSection from './ApiMembersSection';
import type { ApiUsageApp } from './apiUsageApp';

vi.mock('@proton/account/members/hooks', () => ({ useMembers: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementChecksForOrgAndUser: () => [{}] }));
vi.mock('@proton/account/userPermissions/hooks', () => ({ useUserPermissions: () => [{ permissions: null }] }));
vi.mock('@proton/console/organization/getUsersPageAvailability', () => ({ getUsersPageAvailability: vi.fn() }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('@proton/lumo-usage/useApiUsageMembers', () => ({ useApiUsageMembers: vi.fn() }));
vi.mock('@proton/lumo-usage/useMembersLumoApi', () => ({ useMembersLumoApi: vi.fn() }));
vi.mock('@proton/components/components/link/SettingsLink', () => ({
    default: ({ children }: { children: unknown }) => <a href="/users-addresses">{children as string}</a>,
}));

const dates = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10));
const summary = { dates, rows: [], billedClientTypes: ['api', 'api_translate'], isLoading: false, error: false };

const member = (ID: string, Name: string) => ({
    ID,
    Name,
    Role: MEMBER_ROLE.ORGANIZATION_MEMBER,
    State: MEMBER_STATE.STATUS_ENABLED,
    Addresses: [{ Email: `${Name.toLowerCase()}@example.com` }],
});

const entry = (ClientType: string, Model: string, InputTokens: number, OutputTokens: number) => ({
    ClientType,
    Model,
    InputTokens,
    CachedInputTokens: 0,
    OutputTokens,
    Calls: 1,
    CostMicros: 1_000_000,
});

const setup = (app: ApiUsageApp, { canOpenUsersPage = true }: { canOpenUsersPage?: boolean } = {}) => {
    vi.mocked(getUsersPageAvailability).mockReturnValue({ users: canOpenUsersPage });
    const setApiAccess = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useMembers).mockReturnValue([[member('alice', 'Alice'), member('bob', 'Bob')], false] as any);
    vi.mocked(useOrganization).mockReturnValue([{ Settings: { LumoApiEnabled: true } }, false] as any);
    vi.mocked(useApiUsageMembers).mockReturnValue({
        rows: [
            {
                MemberID: 'alice',
                Totals: {} as any,
                Usage: [entry('api_translate', 'lumo-translate', 6_000, 0), entry('api', 'lumo-max', 40_000, 10_000)],
            },
        ],
        isLoading: false,
        error: false,
    });
    vi.mocked(useMembersLumoApi).mockReturnValue({
        enabledByMemberId: { alice: true, bob: false },
        error: false,
        setApiAccess,
        setApiAccessForEveryone: vi.fn().mockResolvedValue(undefined),
    });
    render(<ApiMembersSection app={app} summary={summary} />);
    return { setApiAccess };
};

describe('ApiMembersSection', () => {
    it("shows the credits Translate used, leaving out the Lumo API's, and no tokens or characters", () => {
        setup(APPS.PROTONTRANSLATE);

        // Alice's one Translate call, at the ledger's 1 credit; her Lumo API call is left out
        expect(screen.getByText('1 credit')).toBeInTheDocument();
        expect(screen.queryByText('2 credits')).not.toBeInTheDocument();
        expect(screen.queryAllByText(/^(Tokens|Characters)$/)).toHaveLength(0);
    });

    it("shows the credits the Lumo API's own calls used on Lumo's page", () => {
        setup(APPS.PROTONLUMO);

        expect(screen.getByText('1 credit')).toBeInTheDocument();
        expect(screen.queryAllByText(/^(Tokens|Characters)$/)).toHaveLength(0);
    });

    it('lists members without usage, so their access can be turned on', async () => {
        const { setApiAccess } = setup(APPS.PROTONLUMO);

        fireEvent.click(screen.getByLabelText('Toggle API access for Bob'));

        await waitFor(() => expect(setApiAccess).toHaveBeenCalledWith('bob', true));
    });

    it('links to the users page when the organization can open it', () => {
        setup(APPS.PROTONLUMO);

        expect(screen.getByRole('link', { name: 'Add user' })).toHaveAttribute('href', '/users-addresses');
    });

    it("hides Add user when the users page isn't available, so the link never lands on a redirect", () => {
        setup(APPS.PROTONLUMO, { canOpenUsersPage: false });

        expect(screen.queryByRole('link', { name: 'Add user' })).not.toBeInTheDocument();
    });

    it('filters members by name or email', () => {
        setup(APPS.PROTONLUMO);

        fireEvent.change(screen.getByLabelText('Search members'), { target: { value: 'bob@' } });

        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
        expect(screen.getByText('Bob')).toBeInTheDocument();
    });
});
