import { runSaga } from 'redux-saga';
import { all, fork } from 'redux-saga/effects';

import { syncPendingAliases } from '../../../lib/sync/common/alias';
import type { SyncResultV1 } from '../../../lib/sync/v1/sync';
import type { SyncResultV2 } from '../../../lib/sync/v2/user-events.sync';
import { sagaReturn, sagaSetup } from '../../../utils/tests/saga';
import { bootSuccess, syncResult, syncSuccess } from '../../actions/creators/client';
import type { RootSagaOptions } from '../../types';
import aliasSyncSagas from './alias-sync.sagas';

vi.mock('../../../lib/sync/common/alias', () => ({ syncPendingAliases: vi.fn() }));

const options = {} as RootSagaOptions;

type AliasSyncData = Pick<SyncResultV2['access']['userData'], 'aliasSyncEnabled' | 'pendingAliasToSync'>;

const syncV2Result = (userData: AliasSyncData) => ({ v: 2, access: { userData } }) as unknown as SyncResultV2;

const legacySyncResult = { v: 1 } as unknown as SyncResultV1;

const startAliasSync = () => {
    const saga = sagaSetup();
    const task = runSaga(saga.options, function* () {
        yield all(aliasSyncSagas.map((aliasSyncSaga) => fork(aliasSyncSaga, options)));
    });

    return {
        dispatch: async (action: unknown) => {
            saga.options.dispatch(action);
            await saga.nextTick();
        },
        stop: async () => {
            task.cancel();
            await task.toPromise();
        },
    };
};

describe('Pending SimpleLogin aliases on sync v2', () => {
    let aliasSync: ReturnType<typeof startAliasSync>;

    beforeEach(() => {
        vi.mocked(syncPendingAliases).mockReset();
        vi.mocked(syncPendingAliases).mockImplementation(sagaReturn([]));
        aliasSync = startAliasSync();
    });

    afterEach(() => aliasSync.stop());

    test.each([
        ['booting with a fresh sync', bootSuccess],
        ['a manual sync', syncSuccess],
        ['a full refresh from the server', syncResult],
    ])('imports pending aliases after %s', async (_, syncAction) => {
        await aliasSync.dispatch(syncAction(syncV2Result({ aliasSyncEnabled: true, pendingAliasToSync: 107 })));
        expect(syncPendingAliases).toHaveBeenCalled();
    });

    test('does nothing when no alias is pending', async () => {
        await aliasSync.dispatch(syncSuccess(syncV2Result({ aliasSyncEnabled: true, pendingAliasToSync: 0 })));
        expect(syncPendingAliases).not.toHaveBeenCalled();
    });

    test('does nothing when the user has not turned on alias sync', async () => {
        await aliasSync.dispatch(syncSuccess(syncV2Result({ aliasSyncEnabled: false, pendingAliasToSync: 107 })));
        expect(syncPendingAliases).not.toHaveBeenCalled();
    });

    test('does nothing on legacy sync, which imports them on its own', async () => {
        await aliasSync.dispatch(syncSuccess(legacySyncResult));
        expect(syncPendingAliases).not.toHaveBeenCalled();
    });

    test('does nothing when booting from cache', async () => {
        await aliasSync.dispatch(bootSuccess());
        expect(syncPendingAliases).not.toHaveBeenCalled();
    });
});
