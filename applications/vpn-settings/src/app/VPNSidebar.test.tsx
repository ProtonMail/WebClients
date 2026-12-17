import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import * as orgHooks from '@proton/account/organization/hooks';
import * as hooks from '@proton/account/user/hooks';
import type { SidebarTree } from '@proton/components/components/sidebar/nav/interface';
import type { SectionConfig, SidebarConfig } from '@proton/components/containers/layout/interface';
import { IcBrandProton } from '@proton/icons/icons/IcBrandProton';
import * as navigation from '@proton/vpn/contexts/navigation';

import { VPNSidebar } from './VPNSidebar';

vi.mock('@proton/atoms/Loader/Loader', () => ({
    __esModule: true,
    Loader: () => <progress data-testid="loader" aria-label="Loading…" />,
}));
vi.mock('@proton/components/components/sidebar/Sidebar', () => ({
    __esModule: true,
    default: ({ children }: any) => <div data-testid="sidebar">{children}</div>,
}));
vi.mock('@proton/components/components/sidebar/SidebarList', () => ({
    __esModule: true,
    default: ({ children }: any) => <ul data-testid="sidebar-list">{children}</ul>,
}));
vi.mock('@proton/components/components/sidebar/SidebarNav', () => ({
    __esModule: true,
    default: ({ children }: any) => <nav data-testid="sidebar-nav">{children}</nav>,
}));

vi.mock('@proton/components/components/sidebar/SettingsListItem', () => ({
    __esModule: true,
    default: ({ children, to }: any) => <li data-testid={`item-${to}`}>{children}</li>,
}));

vi.mock('@proton/account/user/hooks');
vi.mock('@proton/account/organization/hooks');
vi.mock('@proton/vpn/contexts/navigation', () => ({
    useB2BAdminNavigation: vi.fn(),
}));

const renderWithRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('VPNSidebar', () => {
    const routesMock: Record<string, SectionConfig> = {
        dashboardV2: { id: 'dashboard-v2', icon: IcBrandProton, text: 'text', to: '/to' },
    };

    const organizationRoutesMock: SidebarConfig = {
        header: 'Org header',
        available: true,
        routes: { org: { id: 'org', icon: IcBrandProton, text: 'text', to: '/org' } },
    };

    beforeEach(() => {
        vi.clearAllMocks();

        (hooks.useUser as Mock).mockReturnValue([{ id: '1' }]);
        (orgHooks.useOrganization as Mock).mockReturnValue([{}, false]);
    });

    it('shows loader when subscription or organization are loading', () => {
        (orgHooks.useOrganization as Mock).mockReturnValue([{}, true]);
        (navigation.useB2BAdminNavigation as Mock).mockReturnValue({
            loading: true,
            enabled: false,
            routes: undefined,
        });

        renderWithRouter(
            <VPNSidebar
                sidebarExpanded={false}
                onSidebarToggle={() => {}}
                routes={routesMock}
                organizationRoutes={organizationRoutesMock}
            />
        );
        expect(screen.getByRole('progressbar')).toBeInTheDocument();
        expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    });

    it('renders old sidebar when admin feature is disabled', () => {
        (navigation.useB2BAdminNavigation as Mock).mockReturnValue({
            enabled: false as const,
            loading: false,
            routes: undefined,
        });

        renderWithRouter(
            <VPNSidebar
                sidebarExpanded={false}
                onSidebarToggle={() => {}}
                routes={routesMock}
                organizationRoutes={organizationRoutesMock}
            />
        );
        expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
        expect(screen.getByTestId('sidebar-list')).toBeInTheDocument();
        expect(screen.getByTestId('item-/to')).toBeInTheDocument();
        expect(screen.getByTestId('item-/org')).toBeInTheDocument();
    });

    it('keeps personal Security visible when organization Security is unavailable', () => {
        (navigation.useB2BAdminNavigation as Mock).mockReturnValue({ enabled: false, loading: false });
        const security = { id: 'security', icon: IcBrandProton, text: 'Security', to: '/security' };

        renderWithRouter(
            <VPNSidebar
                sidebarExpanded={false}
                onSidebarToggle={() => {}}
                routes={{ security }}
                organizationRoutes={{
                    ...organizationRoutesMock,
                    routes: {
                        ...organizationRoutesMock.routes,
                        security: { ...security, to: '/authentication-security', available: false },
                    },
                }}
            />
        );

        expect(screen.getByTestId('item-/security')).toBeInTheDocument();
        expect(screen.queryByTestId('item-/authentication-security')).not.toBeInTheDocument();
    });

    it('renders new sidebar when admin feature is enabled', () => {
        const resolved: SidebarTree = {
            items: [
                {
                    id: 'admin',
                    label: 'Admin',
                    to: '/admin',
                    children: undefined,
                    icon: undefined,
                    meta: {},
                },
            ],
        };

        (navigation.useB2BAdminNavigation as Mock).mockReturnValue({
            enabled: true,
            loading: false,
            nav: { items: [] },
            routes: resolved,
            settings: [],
        });

        renderWithRouter(
            <VPNSidebar
                sidebarExpanded={false}
                onSidebarToggle={() => {}}
                routes={routesMock}
                organizationRoutes={organizationRoutesMock}
            />
        );
        expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    });
});
