import { getEmailSessionForkSearchParameter } from '@proton/shared/lib/authentication/fork/validation';
import {
    GetActiveSessionType,
    type GetActiveSessionsResult,
    getActiveSessions,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { OAuthClientInfo } from '../../api/oauth';
import { getOAuthClientInfo } from '../../api/oauth';
import { type OAuthData, type OAuthForkData, SSOType } from '../actions/forkInterface';
import type { AuthSession } from '../authSession';

type OAuthForkResult =
    | { type: 'invalid' }
    | { type: 'login'; payload: { fork: OAuthForkData; session: AuthSession } }
    | { type: 'switch'; payload: { fork: OAuthForkData; activeSessionsResult: GetActiveSessionsResult } };

const getProduceOAuthForkParameters = () => {
    const searchParams = new URLSearchParams(window.location.search);
    const clientID = searchParams.get('ClientID') || '';
    const oaSession = searchParams.get('OaSession') || '';
    const email = getEmailSessionForkSearchParameter(searchParams);

    return {
        clientID,
        oaSession,
        email,
    };
};

export const handleOAuthFork = async ({ api }: { api: Api }): Promise<OAuthForkResult> => {
    const { clientID, oaSession, email } = getProduceOAuthForkParameters();
    if (!clientID || !oaSession) {
        return {
            type: 'invalid',
        };
    }

    const [activeSessionsResult, { Info }] = await Promise.all([
        getActiveSessions({ api, email }),
        api<{ Info: OAuthClientInfo }>(getOAuthClientInfo(clientID)),
    ]);

    const oauthData: OAuthData = {
        clientInfo: Info,
        clientID,
        oaSession,
    };

    const { session, type } = activeSessionsResult;

    if (type === GetActiveSessionType.AutoPick) {
        const fork: OAuthForkData = { type: SSOType.OAuth, payload: { oauthData } };
        return { type: 'login', payload: { fork, session: { data: session, flow: 'auto-resume' } } };
    }

    return {
        type: 'switch',
        payload: {
            fork: {
                type: SSOType.OAuth,
                payload: { oauthData },
            },
            activeSessionsResult,
        },
    };
};
