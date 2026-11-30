import type { ProduceForkParametersFull } from '@proton/shared/lib/authentication/fork/produce';
import {
    type ActiveSession,
    GetActiveSessionType,
    type GetActiveSessionsResult,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { getPaths } from '../helper';
import { type ProduceForkData, SSOType } from './forkInterface';
import { getActiveSessionLoginResult } from './getActiveSessionLoginResult';
import { getProduceForkLoginResult } from './getProduceForkLoginResult';

vi.mock('./getProduceForkLoginResult', () => ({
    getProduceForkLoginResult: vi.fn(async () => ({ type: 'done', payload: {} })),
}));

const api = vi.fn() as unknown as Api;
const session = { remote: { LocalID: 1 } } as unknown as ActiveSession;

const getSessionsResult = (sessions: ActiveSession[]): GetActiveSessionsResult => ({
    type: GetActiveSessionType.Switch,
    sessions,
});

const getResult = ({ sessions, forkState }: { sessions: ActiveSession[]; forkState?: ProduceForkData }) => {
    const initialSearchParams = new URLSearchParams();
    return getActiveSessionLoginResult({
        api,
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
            payload: { forkParameters: { app: APPS.PROTONMAIL } as ProduceForkParametersFull },
        };
        expect(await getResult({ sessions: [session], forkState })).toMatchObject({
            type: 'sessions-switcher',
            location: `/fr${ACCOUNT_PATHS.SWITCH}`,
        });
    });

    it.each([
        { name: 'the session that went through them', UID: 'uid', interruptions: ['reauth', 'desktop-fork-consent'] },
        { name: 'no other session', UID: 'other', interruptions: undefined },
    ])('resumes the saved fork with its saved interruptions for $name', async ({ UID, interruptions }) => {
        const forkState: ProduceForkData = {
            type: SSOType.Proton,
            payload: { forkParameters: { app: APPS.PROTONPASS } as ProduceForkParametersFull },
        };
        const initialSearchParams = new URLSearchParams();
        await getActiveSessionLoginResult({
            api,
            forkState,
            savedInterruptions: { UID, interruptions: ['reauth', 'desktop-fork-consent'] },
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

        expect(getProduceForkLoginResult).toHaveBeenLastCalledWith(
            expect.objectContaining({ session: expect.objectContaining({ flow: 'auto-resume', interruptions }) })
        );
    });
});
