import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';

import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { isNativeMobileApp } from '../../util/userAgent';
import { ApiDocsPage } from './ApiDocsPage';
import { LUMO_CODE_INSTALL_COMMAND_UNIX, LUMO_CODE_INSTALL_COMMAND_WINDOWS } from './lumoApiDocs.config';

vi.mock('@proton/account/entitlementCatalog/hooks');
vi.mock('@proton/account/member/hook');
vi.mock('../../hooks/useLumoFlags');
vi.mock('../../hooks/useLumoPlan');
vi.mock('../../providers/IsGuestProvider');
vi.mock('../../util/userAgent', () => ({ isNativeMobileApp: vi.fn() }));
vi.mock('../../services/apiUsageDebugStore', () => ({
    useDebugApiAccessDenied: () => false,
    useDebugApiOrganizationMemberView: () => false,
    useDebugApiOrganizationView: () => false,
}));
vi.mock('../../layouts/LumoLayout', () => ({
    LumoLayoutWithDrawer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../../components/Composer/hooks/useNativeComposerVisibilityApi', () => ({
    useNativeComposerVisibilityApi: () => undefined,
}));
vi.mock('../../components/Guest/SignInLink', () => ({ SignInButton: () => <button>Sign in</button> }));
const api = vi.hoisted(() => vi.fn(() => new Promise<unknown>(() => {})));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }));
vi.mock('../api-keys/ApiKeysPanel', () => ({ __esModule: true, default: () => <div>API keys panel</div> }));
vi.mock('../api-keys/ApiUsagePanel', () => ({ ApiUsagePanel: () => <div>API usage panel</div> }));
const upgradeCard = vi.hoisted(() => ({ onSale: false }));
vi.mock('../plan/components/ApiUpgradeCard', () => ({
    ApiUpgradeCard: ({ fallback }: { fallback: ReactNode }) => {
        return upgradeCard.onSale ? <div>Ultra upgrade card</div> : fallback;
    },
}));

const API_NOT_INCLUDED = "Your plan doesn't include API access.";
const ASK_FOR_SEAT = 'Ask your organization administrator to assign a Lumo seat to your account to use the API.';
const BOTH_TABS = ['#api-keys', '#api-usage'] as const;

const renderTab = (
    hash: (typeof BOTH_TABS)[number] | '',
    {
        isGuest = false,
        hasLumoApi = false,
        hasLumoPlus = false,
        isOrgAdmin = false,
        canShowTalkToAdminLumoUpsell = false,
        isEntitlementsLoading = false,
        memberSubscriber = MEMBER_SUBSCRIBER.PAYER,
        isNativeApp = false,
    }: {
        isGuest?: boolean;
        hasLumoApi?: boolean;
        hasLumoPlus?: boolean;
        isOrgAdmin?: boolean;
        canShowTalkToAdminLumoUpsell?: boolean;
        isEntitlementsLoading?: boolean;
        memberSubscriber?: MEMBER_SUBSCRIBER;
        isNativeApp?: boolean;
    }
) => {
    (isNativeMobileApp as Mock).mockReturnValue(isNativeApp);
    (useMember as Mock).mockReturnValue([{ Subscriber: memberSubscriber }, false]);
    (useLumoFlags as Mock).mockReturnValue({ apiKeyManagement: true });
    (useIsGuest as Mock).mockReturnValue(isGuest);
    (useLumoPlan as Mock).mockReturnValue({
        hasLumoPlus,
        isLumoPlanLoading: false,
        canShowTalkToAdminLumoUpsell,
        isOrgAdmin,
        userIsMember: canShowTalkToAdminLumoUpsell,
    });
    (useEntitlementChecksForOrgAndUser as Mock).mockReturnValue([{ hasLumoApi }, isEntitlementsLoading]);
    render(
        <MemoryRouter initialEntries={[`/docs/api${hash}`]}>
            <ApiDocsPage />
        </MemoryRouter>
    );
};

describe('ApiDocsPage models catalog', () => {
    it.each([
        { viewer: 'guest', isGuest: true },
        { viewer: 'signed-in user', isGuest: false },
    ])('requests the paid catalog for a $viewer', ({ isGuest }) => {
        renderTab('', { isGuest });
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'lumo/v1/docs/models',
                method: 'get',
                params: { tier: 'paid' },
                signal: expect.any(AbortSignal),
            })
        );
    });

    it('lists each model with its pricing and hides Apertus', async () => {
        const model = (id: string, name: string) => ({
            id,
            name,
            description: `${name} description`,
            object: 'model',
            archived: false,
            max_context_length: 262144,
            capabilities: { completion_chat: true, function_calling: true, vision: false },
        });
        api.mockResolvedValueOnce({
            object: 'list',
            data: [model('lumo-garden', 'Lumo Garden'), model('apertus-15', 'Apertus 1.5')],
        });
        renderTab('', {});

        expect(await screen.findByRole('heading', { name: 'Lumo Garden' })).toBeVisible();
        expect(screen.getByText('256k context')).toBeVisible();
        expect(screen.queryByText('Apertus 1.5')).not.toBeInTheDocument();
    });

    it('offers a retry when the models cannot load', async () => {
        api.mockRejectedValueOnce(new Error('offline'));
        renderTab('', {});

        expect(await screen.findByText('Models could not load')).toBeVisible();
        expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
    });
});

describe('ApiDocsPage code samples', () => {
    it('keeps the chosen language across every sample', () => {
        renderTab('', {});

        const [firstPython] = screen.getAllByRole('button', { name: 'Python' });
        fireEvent.click(firstPython);

        for (const button of screen.getAllByRole('button', { name: 'Python' })) {
            expect(button).toHaveAttribute('aria-pressed', 'true');
        }
    });
});

describe('ApiDocsPage tools', () => {
    it('explains the tools of the selected chat example next to its code', () => {
        renderTab('', {});

        expect(screen.queryByText('web_search')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Server-side tools' }));
        expect(screen.getByText('web_search')).toBeVisible();

        fireEvent.click(screen.getByRole('button', { name: 'Custom tools' }));
        expect(screen.queryByText('web_search')).not.toBeInTheDocument();
        expect(screen.getByText(/never runs your functions/)).toBeVisible();
    });
});

const installCommand = (command: string) => (_: string, element: Element | null) =>
    element?.tagName === 'CODE' && element.textContent === command;

describe('ApiDocsPage Lumo Code', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows the finished session and the install command', () => {
        vi.spyOn(window, 'matchMedia').mockImplementation(
            (media) => ({ matches: media === '(prefers-reduced-motion: reduce)', media }) as MediaQueryList
        );
        renderTab('', {});

        expect(screen.getByText(/subtracted its arguments/)).toBeVisible();
        expect(screen.getByText(installCommand(LUMO_CODE_INSTALL_COMMAND_UNIX))).toBeVisible();
    });

    it('switches the install command to Windows', () => {
        renderTab('', {});

        fireEvent.click(screen.getByRole('button', { name: /macOS · Linux/ }));
        fireEvent.click(screen.getByRole('menuitemradio', { name: 'Windows' }));

        expect(screen.getByText(installCommand(LUMO_CODE_INSTALL_COMMAND_WINDOWS))).toBeVisible();
    });

    it('does not offer the Workflow Builder', () => {
        renderTab('', {});

        expect(screen.queryByText('Workflow Builder')).not.toBeInTheDocument();
    });
});

describe('ApiDocsPage access', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        upgradeCard.onSale = false;
    });

    it('shows the upgrade card on the Overview tab without the page heading', () => {
        upgradeCard.onSale = true;
        renderTab('#api-usage', {});

        expect(screen.getByText('Ultra upgrade card')).toBeVisible();
        expect(screen.queryByRole('heading', { name: 'API overview' })).not.toBeInTheDocument();
        expect(
            screen.queryByText('Monitor your balance, usage, spending controls, and access.')
        ).not.toBeInTheDocument();
    });

    it('keeps the page heading on the Overview tab when the plan with API access is not on sale', () => {
        renderTab('#api-usage', {});

        expect(screen.getByRole('heading', { name: 'API overview' })).toBeVisible();
        expect(screen.getByText(API_NOT_INCLUDED)).toBeVisible();
    });

    it.each(BOTH_TABS)('tells a seated user whose plan has no API access on %s', (hash) => {
        renderTab(hash, { hasLumoPlus: true });

        expect(screen.getByText(API_NOT_INCLUDED)).toBeVisible();
        expect(screen.queryByRole('button', { name: /upgrade/i })).not.toBeInTheDocument();
    });

    it.each(BOTH_TABS)('tells an admin whose organization has no API access on %s', (hash) => {
        renderTab(hash, { isOrgAdmin: true });
        expect(screen.getByText(API_NOT_INCLUDED)).toBeVisible();
    });

    it('tells a consumer user without a seat or API access', () => {
        renderTab('#api-keys', {});
        expect(screen.getByText(API_NOT_INCLUDED)).toBeVisible();
    });

    it('shows keys to a seated user with API access', () => {
        renderTab('#api-keys', { hasLumoApi: true, hasLumoPlus: true });
        expect(screen.getByText('API keys panel')).toBeVisible();
    });

    it.each([
        ['#api-keys', 'API keys panel'],
        ['#api-usage', 'API usage panel'],
    ] as const)('lets an admin with API access and no seat open %s', (hash, panel) => {
        renderTab(hash, { hasLumoApi: true, isOrgAdmin: true });
        expect(screen.getByText(panel)).toBeVisible();
    });

    it('asks a member without a seat to request one on #api-usage', () => {
        renderTab('#api-usage', { hasLumoApi: true, canShowTalkToAdminLumoUpsell: true });
        expect(screen.getByText(ASK_FOR_SEAT)).toBeVisible();
        expect(screen.getByText('Monitor your API usage.')).toBeVisible();
    });

    it('asks the administrator who pays to add credits first', () => {
        renderTab('', { hasLumoApi: true, isOrgAdmin: true });

        expect(screen.getByRole('button', { name: 'Manage balance' })).toBeVisible();
    });

    it('does not ask the administrator who pays to add credits inside the native mobile app', () => {
        renderTab('', { hasLumoApi: true, isOrgAdmin: true, isNativeApp: true });

        expect(screen.getByRole('button', { name: 'View usage' })).toBeVisible();
        expect(screen.getByText('Check your balance')).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Manage balance' })).not.toBeInTheDocument();
        expect(screen.queryByText(/add credits/i)).not.toBeInTheDocument();
    });

    it('points an administrator who does not pay to their usage, not to the balance', () => {
        renderTab('', { hasLumoApi: true, isOrgAdmin: true, memberSubscriber: MEMBER_SUBSCRIBER.NON_PAYER });

        expect(screen.getByRole('button', { name: 'View usage' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Manage balance' })).not.toBeInTheDocument();
    });

    it('points a member to their usage, not to the balance', () => {
        renderTab('', { hasLumoApi: true, canShowTalkToAdminLumoUpsell: true });

        expect(screen.getByRole('button', { name: 'View usage' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Manage balance' })).not.toBeInTheDocument();
    });

    it('lets a member without a seat open their keys to revoke them', () => {
        renderTab('#api-keys', { hasLumoApi: true, canShowTalkToAdminLumoUpsell: true });
        expect(screen.getByText('API keys panel')).toBeVisible();
    });

    it('does not open the keys of a user outside an organization without a seat', () => {
        renderTab('#api-keys', { hasLumoApi: true });
        expect(screen.queryByText('API keys panel')).not.toBeInTheDocument();
    });

    it('tells a member without a seat when the organization has no API access', () => {
        renderTab('#api-keys', { canShowTalkToAdminLumoUpsell: true });
        expect(screen.getByText(API_NOT_INCLUDED)).toBeVisible();
    });

    it.each(BOTH_TABS)('waits for the entitlements before deciding on %s', (hash) => {
        renderTab(hash, { isEntitlementsLoading: true });

        expect(screen.getByText('Loading…')).toBeVisible();
        expect(screen.queryByText(API_NOT_INCLUDED)).not.toBeInTheDocument();
    });

    it('contains a failed entitlements request inside the page', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        (useEntitlementChecksForOrgAndUser as Mock).mockImplementation(() => {
            throw new Error('entitlements request failed');
        });
        (useLumoFlags as Mock).mockReturnValue({ apiKeyManagement: true });
        (useIsGuest as Mock).mockReturnValue(false);
        (useLumoPlan as Mock).mockReturnValue({ isLumoPlanLoading: false });

        render(
            <MemoryRouter initialEntries={['/docs/api#api-keys']}>
                <ApiDocsPage />
            </MemoryRouter>
        );

        expect(screen.getByText('Something went wrong')).toBeVisible();
    });

    it.each(BOTH_TABS)('asks a guest to sign in without loading account data on %s', (hash) => {
        renderTab(hash, { isGuest: true });

        expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
        expect(useEntitlementChecksForOrgAndUser).not.toHaveBeenCalled();
        expect(useMember).not.toHaveBeenCalled();
    });
});
