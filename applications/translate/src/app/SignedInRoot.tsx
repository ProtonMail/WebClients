/** Loaded only for a signed-in session. */
import type { ReactNode } from 'react';
import { Router } from 'react-router-dom';

import ApiProvider from '@proton/components/containers/api/ApiProvider';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage';
import StandardPrivateApp from '@proton/components/containers/app/StandardPrivateApp';
import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import EventManagerProvider from '@proton/components/containers/eventManager/EventManagerProvider';
import { EventManagerV6Provider } from '@proton/components/containers/eventManager/EventManagerV6Provider';
import { ProtonStoreProvider } from '@proton/redux-shared-store/sharedProvider';
import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { UnleashFlagProviderWithToolbar } from '@proton/unleash/UnleashFlagProviderWithToolbar';

import { SignedInAccountProvider } from './providers/SignedInAccountProvider';
import type { AccountSession } from './startAccount';
import { extraThunkArguments } from './store/thunk';

interface Props {
    session: AccountSession;
    api: ApiWithListener;
    authentication: AuthenticationStore;
    children: ReactNode;
}

const SignedInRoot = ({ session, api, authentication, children }: Props) => (
    <ProtonStoreProvider store={session.store}>
        <AuthenticationProvider store={authentication}>
            <UnleashFlagProviderWithToolbar unleashClient={session.unleashClient}>
                <Router history={session.history}>
                    <EventManagerProvider eventManager={extraThunkArguments.eventManager}>
                        <EventManagerV6Provider
                            coreEventV6Manager={extraThunkArguments.coreEventV6Manager}
                            mailEventV6Manager={undefined}
                            contactEventV6Manager={undefined}
                            calendarEventV6Manager={undefined}
                        >
                            <ApiProvider api={api}>
                                <ErrorBoundary big component={<StandardErrorPage big />}>
                                    <StandardPrivateApp>
                                        <SignedInAccountProvider>{children}</SignedInAccountProvider>
                                    </StandardPrivateApp>
                                </ErrorBoundary>
                            </ApiProvider>
                        </EventManagerV6Provider>
                    </EventManagerProvider>
                </Router>
            </UnleashFlagProviderWithToolbar>
        </AuthenticationProvider>
    </ProtonStoreProvider>
);

export default SignedInRoot;
