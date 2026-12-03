import { useEffect, useRef, useState } from 'react';
import { Router } from 'react-router-dom';

import { FlagProvider } from '@unleash/proxy-client-react';

import { useNotifications } from '@proton/app-context/useNotifications';
import UnauthenticatedApiProvider from '@proton/components/containers/api/UnauthenticatedApiProvider';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage';
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import type { MeetStore } from '@proton/meet/store/store';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { ProtonStoreProvider } from '@proton/redux-shared-store/sharedProvider';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';
import { captureMessage } from '@proton/shared/lib/helpers/sentry';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { UnauthenticatedApi } from '@proton/shared/lib/unauthApi/unAuthenticatedApi';
import noop from '@proton/utils/noop';

import { bootstrapGuestApp } from '../bootstrap';
import config from '../config';
import { GuestDriveApiContext } from '../contexts/GuestDriveApiContext';
import { MeetCoreClientContext } from '../contexts/MeetCoreClientContext';
import { TrackedLoaderPage } from '../telemetry/TrackedLoaderPage';
import { markBootstrapLoaderUnmount } from '../telemetry/loadPerformance';
import type { MeetCoreClient } from '../wasm/MeetCoreClient';
import { loadEntryRouteContainer, preloadRouteContainersWhenIdle } from './lazyRouteContainers';

type ExtraThunkArguments = Omit<ProtonThunkArguments, 'config' | 'api' | 'eventManager'> & {
    unauthenticatedApi: UnauthenticatedApi;
    driveApi: Api;
};

interface GuestContainerProps {
    children: React.ReactNode;
}

export const GuestContainer = ({ children }: GuestContainerProps) => {
    const [initialised, setInitialised] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const notificationsManager = useNotifications();

    const storeRef = useRef<MeetStore>(undefined);

    const extraThunkArgumentsRef = useRef<ExtraThunkArguments>(undefined);
    const meetCoreClientRef = useRef<MeetCoreClient | null>(null);

    useEffect(() => {
        const initialiseServicesAndStore = async (signal: AbortSignal) => {
            try {
                const [
                    { store, authentication, unleashClient, unauthenticatedApi, driveApi, history, meetCoreClient },
                ] = await Promise.all([
                    bootstrapGuestApp(config, notificationsManager, signal),
                    loadEntryRouteContainer().catch(noop),
                ]);

                if (signal.aborted) {
                    return;
                }

                storeRef.current = store;

                extraThunkArgumentsRef.current = {
                    authentication,
                    unleashClient,
                    unauthenticatedApi,
                    driveApi,
                    history,
                };

                meetCoreClientRef.current = meetCoreClient;

                setInitialised(true);
                preloadRouteContainersWhenIdle(true);
            } catch (error) {
                if (signal.aborted) {
                    return;
                }
                captureMessage('Error initializing guest services and store', { level: 'error', extra: { error } });
                setError(getNonEmptyErrorMessage(error));
            }
        };

        const abortController = new AbortController();

        void initialiseServicesAndStore(abortController.signal);

        return () => abortController.abort();
    }, [notificationsManager]);

    if (error) {
        return <StandardLoadErrorPage errorMessage={error} />;
    }

    if (!initialised) {
        return <TrackedLoaderPage onUnmount={markBootstrapLoaderUnmount} />;
    }

    const { unauthenticatedApi, driveApi, authentication, unleashClient, history } =
        extraThunkArgumentsRef.current as ExtraThunkArguments;

    return (
        <ProtonStoreProvider store={storeRef.current as MeetStore}>
            <AuthenticationProvider store={authentication}>
                <Router history={history}>
                    <FlagProvider unleashClient={unleashClient} startClient={false}>
                        <UnauthenticatedApiProvider unauthenticatedApi={unauthenticatedApi}>
                            <MeetCoreClientContext.Provider value={meetCoreClientRef.current}>
                                <GuestDriveApiContext.Provider value={driveApi}>
                                    <ErrorBoundary big component={<StandardErrorPage big />}>
                                        <NotificationsChildren />
                                        {children}
                                    </ErrorBoundary>
                                </GuestDriveApiContext.Provider>
                            </MeetCoreClientContext.Provider>
                        </UnauthenticatedApiProvider>
                    </FlagProvider>
                </Router>
            </AuthenticationProvider>
        </ProtonStoreProvider>
    );
};
