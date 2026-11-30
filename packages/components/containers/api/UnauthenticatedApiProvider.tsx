import type { ComponentType, ReactNode } from 'react';

import { ApiContext } from '@proton/app-context/apiContext';
import type { UnauthenticatedApi } from '@proton/shared/lib/unauthApi/unAuthenticatedApi';

import ApiModalsHV from './ApiModalsHV';
import UnauthenticatedApiChallenge from './UnauthenticatedApiChallenge';
import type { SessionNotificationMethodProps } from './humanVerification/HumanVerificationForm';

interface Props {
    children: ReactNode;
    unauthenticatedApi: UnauthenticatedApi;
    sessionNotificationMethod?: ComponentType<SessionNotificationMethodProps>;
}

const UnauthenticatedApiProvider = ({ unauthenticatedApi, sessionNotificationMethod, children }: Props) => {
    return (
        <>
            <UnauthenticatedApiChallenge unauthenticatedApi={unauthenticatedApi} />
            {/* The api modals are rendered outside of this provider, so this session answers its own challenges */}
            <ApiModalsHV
                api={unauthenticatedApi.apiCallback}
                events={unauthenticatedApi}
                sessionNotificationMethod={sessionNotificationMethod}
            />
            <ApiContext.Provider value={unauthenticatedApi.apiCallback}>{children}</ApiContext.Provider>
        </>
    );
};

export default UnauthenticatedApiProvider;
