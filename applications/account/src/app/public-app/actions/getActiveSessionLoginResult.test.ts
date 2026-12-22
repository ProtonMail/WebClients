import {
    type ProduceForkParametersFull,
    getProduceForkDestination,
} from '@proton/shared/lib/authentication/fork/produce';
import {
    type ActiveSession,
    GetActiveSessionType,
    type GetActiveSessionsResult,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { getPaths } from '../helper';
import { type ProduceForkData, SSOType } from './forkInterface';
import { getActiveSessionLoginResult } from './getActiveSessionLoginResult';

const session = { remote: { LocalID: 1 } } as unknown as ActiveSession;

const getSessionsResult = (sessions: ActiveSession[]): GetActiveSessionsResult => ({
    type: GetActiveSessionType.Switch,
    sessions,
});

const getResult = ({ sessions, forkState }: { sessions: ActiveSession[]; forkState?: ProduceForkData }) => {
    const initialSearchParams = new URLSearchParams();
    return getActiveSessionLoginResult({
        forkState,
        sessionsResult: getSessionsResult(sessions),
        initialSearchParams,
        paths: getPaths({
            maybeLocalePrefix: 'fr',
            forkState,
            app: undefined,
            productParam: undefined,
            searchParams: initialSearchParams,
        }),
    });
};

describe('getActiveSessionLoginResult', () => {
    it('opens the account switcher in the language of the page', async () => {
        expect(await getResult({ sessions: [session] })).toEqual({
            type: 'sessions-switcher',
            payload: null,
            location: `/fr${ACCOUNT_PATHS.SWITCH}`,
        });
    });

    it('opens the login page in the language of the page without sessions', async () => {
        expect(await getResult({ sessions: [] })).toMatchObject({ location: `/fr${ACCOUNT_PATHS.LOGIN}` });
    });

    it('opens the account switcher in the language of the page for a fork', async () => {
        const forkState: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: { app: APPS.PROTONMAIL } as ProduceForkParametersFull,
                delivery: {
                    type: 'page',
                    destination: getProduceForkDestination(new URLSearchParams(), APPS.PROTONMAIL),
                },
            },
        };
        expect(await getResult({ sessions: [session], forkState })).toMatchObject({
            type: 'sessions-switcher',
            location: `/fr${ACCOUNT_PATHS.SWITCH}`,
        });
    });

    it('signs in to the saved fork with the session it resumes', async () => {
        const forkState: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: { app: APPS.PROTONPASS } as ProduceForkParametersFull,
                delivery: {
                    type: 'page',
                    destination: getProduceForkDestination(new URLSearchParams(), APPS.PROTONPASS),
                },
            },
        };
        const initialSearchParams = new URLSearchParams();
        const result = await getActiveSessionLoginResult({
            forkState,
            sessionsResult: {
                type: GetActiveSessionType.AutoPick,
                session: { UID: 'uid', localID: 1 },
                sessions: [session],
            } as unknown as GetActiveSessionsResult,
            initialSearchParams,
            paths: getPaths({
                maybeLocalePrefix: '',
                forkState,
                app: undefined,
                productParam: undefined,
                searchParams: initialSearchParams,
            }),
        });

        expect(result).toMatchObject({
            type: 'produce-fork',
            payload: { session: { data: { UID: 'uid' }, flow: 'auto-resume' }, data: forkState },
        });
    });
});
