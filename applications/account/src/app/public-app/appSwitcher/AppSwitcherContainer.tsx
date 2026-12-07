import type { ReactElement } from 'react';
import { useState } from 'react';

import { c } from 'ttag';

import type { AvailableApp } from '@proton/account/availableApps/apps';
import { Button } from '@proton/atoms/Button/Button';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import SimpleDropdown from '@proton/components/components/dropdown/SimpleDropdown';
import Logo from '@proton/components/components/logo/Logo';
import ProtonLogo from '@proton/components/components/logo/ProtonLogo';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel';
import { IcCrossCircleFilled } from '@proton/icons/icons/IcCrossCircleFilled';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import { getForbiddenApps } from '@proton/shared/lib/apps/apps';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import { wait } from '@proton/shared/lib/helpers/promise';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';

import type { AuthSession, OnLoginCallbackArguments } from '../authSession';
import ExploreAppsListV2 from '../components/ExploreAppsListV2/ExploreAppsListV2';
import { getExploreApps, getForbiddenAppConfigs } from '../components/ExploreAppsListV2/exploreApps';
import { useExploreAppsListTelemetry } from '../components/ExploreAppsListV2/exploreAppsListTelemetry';
import PublicUserItem from '../components/PublicUserItem';
import Layout from '../layout/Layout';
import { PublicAppContext } from '../state-machine/PublicAppContext';
import { selectLoggingIn } from '../state-machine/publicAppStateMachine';

interface EnhancedAuthSession extends OnLoginCallbackArguments {
    data: OnLoginCallbackArguments['data'] & {
        Organization: Organization | undefined;
    };
}

export type AppSwitcherState = {
    session: EnhancedAuthSession;
    /** With their tiers, which the explore apps list sorts */
    availableApps: AvailableApp[];
    error?: {
        type: 'unsupported-app';
        app: APP_NAMES;
    };
};

const Disabled = ({ children }: { children: ReactElement }) => {
    return (
        <div className="relative">
            <div
                style={{
                    filter: 'grayscale(100%)',
                    opacity: 0.5,
                }}
            >
                {children}
            </div>
            <IcCrossCircleFilled className="absolute color-danger top-0 right-0 bg-norm rounded-xl border border-transparent" />
        </div>
    );
};

const getUnsupportedAppErrorMessage = ({
    app,
    organization,
    forbiddenApps,
}: {
    app: APP_NAMES;
    organization?: Organization;
    forbiddenApps: Set<APP_NAMES>;
}) => {
    const appName = getAppName(app);
    const organizationName = organization?.Name || '';

    if (forbiddenApps.has(app)) {
        return c('Info').t`**${appName}** is not available for your account.`;
    }

    return organization && organizationName
        ? c('Info').t`**${appName}** is not supported in your organization **${organizationName}**.`
        : c('Info').t`**${appName}** is not supported.`;
};

const UnsupportedAppError = ({
    app,
    organization,
    forbiddenApps,
}: {
    app: APP_NAMES;
    organization?: Organization;
    forbiddenApps: Set<APP_NAMES>;
}) => {
    return (
        <div
            className="flex flex-row items-center gap-2 px-3 py-2 border rounded bg-norm border-weak mb-6 mt-6"
            data-testid="app-unsupported"
        >
            <div className="shrink-0">
                <Disabled>
                    <Logo
                        appName={app}
                        size={15}
                        variant="glyph-only"
                        fallback={<ProtonLogo variant="glyph-only" size={15} />}
                    />
                </Disabled>
            </div>
            <div className="flex-1">
                {getBoldFormattedText(getUnsupportedAppErrorMessage({ app, organization, forbiddenApps }))}
            </div>
        </div>
    );
};

interface Props {
    state: AppSwitcherState;
}

const AppSwitcherContainer = ({ state }: Props) => {
    const publicApp = PublicAppContext.useActorRef();
    const loading = PublicAppContext.useSelector(selectLoggingIn);
    // Without a request id, a failed login shows as an error on the page
    const onLogin = (session: AuthSession) => publicApp.send({ type: 'login.requested', session });
    const onSwitch = () => publicApp.send({ type: 'switch.requested' });
    const [exploredApp, setExploredApp] = useState<APP_NAMES>();
    const session = state.session;
    const error = state.error;
    const { User, Organization, persistedSession } = session.data;

    const { sendAppClick } = useExploreAppsListTelemetry();

    const forbiddenApps = getForbiddenApps(User);

    // A sign-in for another app whose product is disabled: the browser already signed out of its session
    if (persistedSession.ephemeral && error?.type === 'unsupported-app') {
        return (
            <Layout toApp={undefined} hasDecoration={false}>
                <div className="max-w-custom mx-auto" style={{ '--max-w-custom': '30rem' }}>
                    <UnsupportedAppError organization={Organization} app={error.app} forbiddenApps={forbiddenApps} />
                </div>
            </Layout>
        );
    }

    // The available apps don't account for OAuth sessions, which only VPN allows, nor the desktop Mail app, which only
    // opens Mail and Calendar itself and would send other apps to the browser
    const availableApps = state.availableApps.filter(({ app }) => {
        if (persistedSession.source === SessionSource.Oauth) {
            return app === APPS.PROTONVPN_SETTINGS;
        }
        return !isElectronMail || app === APPS.PROTONMAIL || app === APPS.PROTONCALENDAR;
    });

    const apps = getExploreApps(availableApps, User).concat(getForbiddenAppConfigs(forbiddenApps));

    const goToAccountSettings = (source: 'settings' | 'settings-menu') => async () => {
        // The machine ignores a login while another one runs
        if (loading) {
            return;
        }
        setExploredApp(undefined);
        sendAppClick({
            appName: APPS.PROTONACCOUNT,
            openMethod: source,
        });
        await wait(50); // This ensures the telemetry event has time to be initiated and sent before the page redirects

        onLogin({
            ...session,
            appIntent: {
                app: APPS.PROTONACCOUNT,
                ref: 'product-switch',
            },
        });
    };

    return (
        <Layout
            toApp={undefined}
            hasDecoration={false}
            topRight={
                <SimpleDropdown
                    as={PublicUserItem}
                    originalPlacement="bottom-end"
                    title={c('Action').t`Switch or add account`}
                    User={User}
                >
                    <DropdownMenu>
                        <DropdownMenuButton
                            className="flex flex-nowrap items-center gap-2 text-left"
                            onClick={onSwitch}
                        >
                            <IcPlus />
                            {c('Action').t`Switch or add account`}
                        </DropdownMenuButton>
                        <DropdownMenuButton
                            className="flex flex-nowrap items-center gap-2 text-left"
                            onClick={goToAccountSettings('settings-menu')}
                        >
                            <IcCogWheel className="shrink-0" />
                            {c('Action').t`Account settings`}
                        </DropdownMenuButton>
                    </DropdownMenu>
                </SimpleDropdown>
            }
            mainClassName="flex flex-column flex-nowrap h-full"
            layoutClassName="h-full"
            containerClassName="h-full"
        >
            <div className="shrink-0">
                <header className="mt-6 mb-8 md:mb-10 lg:mb-20 text-center fade-in">
                    <h1 className="text-2xl md:text-6xl text-semibold mb-2">{c('Action').t`Welcome`}</h1>
                    <p className="m-0 md:text-lg color-weak">{c('Info').t`Privacy and security starts here`}</p>
                    {error?.type === 'unsupported-app' && (
                        <div className="mt-6 max-w-custom mx-auto" style={{ '--max-w-custom': '30rem' }}>
                            <UnsupportedAppError
                                organization={Organization}
                                app={error.app}
                                forbiddenApps={forbiddenApps}
                            />
                        </div>
                    )}
                </header>
                <div>
                    <ExploreAppsListV2
                        apps={apps}
                        localID={persistedSession.localID}
                        loadingApp={loading ? (exploredApp ?? APPS.PROTONACCOUNT) : undefined}
                        onExplore={(app) => {
                            setExploredApp(app);
                            onLogin({
                                ...session,
                                appIntent: {
                                    app,
                                    ref: 'product-switch',
                                },
                            });
                        }}
                    />
                </div>
            </div>
            <div className="w-full text-center mt-auto fade-in py-4 shrink-0">
                <Button
                    pill
                    shape="outline"
                    className="inline-flex items-center gap-2"
                    style={{
                        '--button-default-border-color': 'color-mix(in srgb, var(--primary) 28%, transparent)',
                        '--button-default-background-color': 'transparent',
                    }}
                    onClick={goToAccountSettings('settings')}
                >
                    <IcCogWheel className="shrink-0" />
                    {c('Action').t`Settings`}
                </Button>
            </div>
        </Layout>
    );
};

export default AppSwitcherContainer;
