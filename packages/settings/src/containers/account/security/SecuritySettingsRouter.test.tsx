import type { ReactNode } from 'react';
import { MemoryRouter, Route } from 'react-router-dom';

import { render, screen, within } from '@testing-library/react';

import { APPS } from '@proton/shared/lib/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import { type AccountRouterParamsOverrides, buildAccountRouterParams } from '../../../testing/buildAccountRouterParams';
import { getAccountAppRoutes } from '../routes';
import SecuritySettingsRouter from './SecuritySettingsRouter';

// Page layouts need app-wide providers; these tests are about which page and rows render, so stand-ins show the title
vi.mock('@proton/components/containers/layout/PrivateMainSettingsArea', () => ({
    __esModule: true,
    default: ({ config, children }: { config: { text: string }; children: ReactNode }) => (
        <main>
            <h1>{config.text}</h1>
            {children}
        </main>
    ),
}));
vi.mock('@proton/components/containers/layout/PrivateMainSubSettingsArea', () => ({
    __esModule: true,
    default: ({ title, backTo, children }: { title: string; backTo: string; children: ReactNode }) => (
        <main>
            <a href={backTo}>Back</a>
            <h1>{title}</h1>
            {children}
        </main>
    ),
}));

// Each subpage's content is an existing section, stood in by its name
// Function declarations: vi.mock is hoisted above the imports and any const
function mockSection(name: string) {
    return () => <div>{name} content</div>;
}
vi.mock('@proton/account-security/signInRestriction/SignInRestrictionSection', () => ({
    __esModule: true,
    default: mockSection('SignInRestrictionSection'),
}));
vi.mock('@proton/account-security/sso/AuthDevicesSettings', () => ({
    __esModule: true,
    default: mockSection('AuthDevicesSettings'),
}));
vi.mock('@proton/components/containers/account/TwoFactorSection', () => ({
    __esModule: true,
    default: mockSection('TwoFactorSection'),
}));
vi.mock('@proton/components/containers/credentialLeak/CredentialLeakSection', () => ({
    __esModule: true,
    default: mockSection('CredentialLeakSection'),
}));
vi.mock('@proton/organization/logs/LogsSection', () => ({
    __esModule: true,
    default: mockSection('LogsSection'),
}));
vi.mock('@proton/organization/sentinel/SentinelSection', () => ({
    SentinelSection: mockSection('SentinelSection'),
}));
vi.mock('@proton/components/containers/sessions/SessionsSection', () => ({
    __esModule: true,
    default: mockSection('SessionsSection'),
}));

// Rows read live data; their own tests cover that, so here a row is just its link
function mockRow() {
    return {
        __esModule: true,
        default: ({ to, title }: { to: string; title: string }) => <a href={to}>{title}</a>,
    };
}
vi.mock('@proton/components/containers/layout/SettingsNavItem', () => mockRow());
vi.mock('./navItems/SignInRestrictionNavItem', () => mockRow());
vi.mock('./navItems/TwoFactorNavItem', () => mockRow());
vi.mock('./navItems/SentinelNavItem', () => mockRow());
vi.mock('./navItems/BreachesNavItem', () => mockRow());
vi.mock('./navItems/SessionsNavItem', () => mockRow());
vi.mock('./navItems/LogsNavItem', () => mockRow());

// Settings embedded in another app are prefixed with that app, e.g. /mail/security
const PATH = '/mail';

const globalSsoUser = buildUser({ Flags: { ...buildUser().Flags, sso: true }, Keys: buildUser().Keys });

const setup = (url: string, overrides: AccountRouterParamsOverrides = {}, path = PATH) => {
    const { security, dataPrivacy } = getAccountAppRoutes(buildAccountRouterParams(overrides)).routes;
    let currentLocation = '';

    render(
        <MemoryRouter initialEntries={[url]}>
            {/* As in AccountSettingsRouter: the router only exists under /security, so a redirect elsewhere unmounts it */}
            <Route path={`${path}/security`}>
                <SecuritySettingsRouter
                    app={APPS.PROTONMAIL}
                    security={security}
                    dataPrivacy={dataPrivacy}
                    path={path}
                />
            </Route>
            <Route
                render={({ location }) => {
                    currentLocation = `${location.pathname}${location.search}${location.hash}`;
                    return null;
                }}
            />
        </MemoryRouter>
    );

    return { getLocation: () => currentLocation };
};

const getRowTitles = () =>
    within(screen.getByRole('main'))
        .queryAllByRole('link')
        .map((link) => link.textContent);

describe('SecuritySettingsRouter', () => {
    describe('overview', () => {
        it('shows the groups and the rows a regular user can use, in config order', () => {
            setup('/mail/security');

            expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument();
            expect(screen.getByText('Sign-in protection')).toBeInTheDocument();
            expect(screen.getByText('Threat protection')).toBeInTheDocument();
            expect(screen.getByText('Activity')).toBeInTheDocument();
            // Rows are matched to subroutes by position, so a wrong order would hide or show the wrong ones
            expect(getRowTitles()).toEqual([
                'Restrict sign-in',
                'Two-factor authentication',
                'Proton Sentinel',
                'Dark Web Monitoring',
                'Session management',
                'Account monitor and security logs',
            ]);
        });

        it('links each row to its subpage under the app prefix', () => {
            setup('/mail/security');

            expect(screen.getByRole('link', { name: 'Proton Sentinel' })).toHaveAttribute(
                'href',
                '/mail/security/sentinel'
            );
            expect(screen.getByRole('link', { name: 'Account monitor and security logs' })).toHaveAttribute(
                'href',
                '/mail/security/logs'
            );
        });

        it('hides a group when none of its rows are available', () => {
            // Global SSO accounts have no 2FA (their identity provider handles it) and no sign-in restriction
            setup('/mail/security', { user: globalSsoUser });

            expect(screen.queryByText('Sign-in protection')).not.toBeInTheDocument();
            expect(getRowTitles()).toEqual([
                'Proton Sentinel',
                'Dark Web Monitoring',
                'Devices management',
                'Session management',
                'Account monitor and security logs',
            ]);
        });
    });

    describe('subpages', () => {
        it.each([
            ['/mail/security/two-fa', 'Two-factor authentication', 'TwoFactorSection'],
            ['/mail/security/sentinel', 'Proton Sentinel', 'SentinelSection'],
            ['/mail/security/breaches', 'Dark Web Monitoring', 'CredentialLeakSection'],
            ['/mail/security/sessions', 'Session management', 'SessionsSection'],
            ['/mail/security/logs', 'Account monitor and security logs', 'LogsSection'],
        ])('%s shows the %s page', (url, title, section) => {
            setup(url);

            expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
            expect(screen.getByText(`${section} content`)).toBeInTheDocument();
            expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/mail/security');
        });

        it('shows the sign-in restriction page when it is available', () => {
            setup('/mail/security/sign-in-restriction');

            expect(screen.getByText('SignInRestrictionSection content')).toBeInTheDocument();
        });

        it('shows the devices page to global SSO accounts', () => {
            setup('/mail/security/devices', { user: globalSsoUser });

            expect(screen.getByText('AuthDevicesSettings content')).toBeInTheDocument();
        });

        it('redirects to the overview from a subpage the user cannot use', () => {
            // Devices management is only for global SSO accounts
            const { getLocation } = setup('/mail/security/devices');

            expect(getLocation()).toBe('/mail/security');
            expect(screen.queryByText('AuthDevicesSettings content')).not.toBeInTheDocument();
            expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument();
        });

        it('redirects to the overview from an unknown subpage', () => {
            const { getLocation } = setup('/mail/security/unknown');

            expect(getLocation()).toBe('/mail/security');
            expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument();
        });
    });

    describe('links to the old single page', () => {
        it('opens the subpage an old anchor pointed to', () => {
            const { getLocation } = setup('/mail/security#breaches');

            expect(getLocation()).toBe('/mail/security/breaches');
            expect(screen.getByText('CredentialLeakSection content')).toBeInTheDocument();
        });

        it('sends old privacy anchors to the Data and privacy page', () => {
            const { getLocation } = setup('/mail/security#privacy');

            expect(getLocation()).toBe('/mail/data-privacy#data-collection');
        });

        it('opens the Sentinel page for Sentinel links, keeping the parameter for it to act on', () => {
            const { getLocation } = setup('/mail/security?sentinel-unsubscribe=true');

            expect(getLocation()).toBe('/mail/security/sentinel?sentinel-unsubscribe=true');
            expect(screen.getByText('SentinelSection content')).toBeInTheDocument();
        });

        it('opens the Dark Web Monitoring page for its email links, keeping the parameter for it to act on', () => {
            const { getLocation } = setup('/mail/security?dwm-unsubscribe=true');

            expect(getLocation()).toBe('/mail/security/breaches?dwm-unsubscribe=true');
            expect(screen.getByText('CredentialLeakSection content')).toBeInTheDocument();
        });

        it.each(['#sign-in', '#threat-protection', '#activity'])(
            'keeps the overview for its own group anchor %s',
            (hash) => {
                const { getLocation } = setup(`/mail/security${hash}`);

                expect(getLocation()).toBe(`/mail/security${hash}`);
                expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument();
            }
        );

        it('sends the old sign-in protection anchor, now distinct from the group anchor, to Restrict sign-in', () => {
            const { getLocation } = setup('/mail/security#sign-in-protection');

            expect(getLocation()).toBe('/mail/security/sign-in-restriction');
        });

        it('also opens the subpage when the link has a trailing slash', () => {
            const { getLocation } = setup('/mail/security/#breaches');

            expect(getLocation()).toBe('/mail/security/breaches');
        });
    });

    // The links Proton sends in emails, as they are in the email templates (php-email-template-generator) and
    // Slim-API. account.proton.me/security has no app in its path: those settings are served without a prefix
    describe('links in emails', () => {
        it.each([
            // Proton Sentinel monthly summary, footer of Sentinel emails, Sentinel activation campaign
            ['', '/security#logs', '/security/logs', 'LogsSection'],
            ['', '/security#sentinel', '/security/sentinel', 'SentinelSection'],
            [
                '',
                '/security?sentinel-unsubscribe=true#sentinel',
                '/security/sentinel?sentinel-unsubscribe=true',
                'SentinelSection',
            ],
            ['', '/security?enable-sentinel=true', '/security/sentinel?enable-sentinel=true', 'SentinelSection'],
            // Footer of Dark Web Monitoring emails, and the breach alert from Slim-API
            [
                '',
                '/security?dwm-unsubscribe=true#breaches',
                '/security/breaches?dwm-unsubscribe=true',
                'CredentialLeakSection',
            ],
            [
                '/mail',
                '/mail/security?dwm-enable=true#breaches',
                '/mail/security/breaches?dwm-enable=true',
                'CredentialLeakSection',
            ],
            // Phone scam notification (account.proton.me/u/1/mail/…: the /u/1 session part is the app's basename)
            ['/mail', '/mail/security#breaches', '/mail/security/breaches', 'CredentialLeakSection'],
            ['/mail', '/mail/security#sentinel', '/mail/security/sentinel', 'SentinelSection'],
        ])('opens %s%s on its page, keeping the parameter for it to act on', (path, url, expected, section) => {
            const { getLocation } = setup(url, {}, path);

            expect(getLocation()).toBe(expected);
            expect(screen.getByText(`${section} content`)).toBeInTheDocument();
        });

        it('keeps the overview for the plain Security link of the Sentinel activation campaign', () => {
            const { getLocation } = setup('/security', {}, '');

            expect(getLocation()).toBe('/security');
            expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument();
        });
    });
});
