import type { Task } from 'redux-saga';
import { runSaga } from 'redux-saga';

import { exposeApi } from '../../../lib/api/api';
import { getItemKey } from '../../../lib/items/item.utils';
import type { CompromisedPasswordEntry } from '../../../lib/monitor/types';
import { obfuscate } from '../../../utils/obfuscate/xor';
import { sagaSetup } from '../../../utils/tests/saga';
import { itemEdit } from '../../actions/creators/item';
import { compromisedPasswordUpdate } from '../../actions/creators/monitor';
import compromisedPasswordCheck from './compromised-password-check.saga';

const checkPasswordCompromised = vi.fn();

vi.mock('../../../lib/monitor/compromised-password.request', async () => ({
    checkPasswordCompromised: (...args: unknown[]) => checkPasswordCompromised(...args),
}));

let cache: Record<string, CompromisedPasswordEntry> = {};

exposeApi({ getState: () => ({ online: true, unreachable: false }) } as any);

vi.mock('../../selectors/user', async () => ({
    ...(await vi.importActual('../../selectors/user')),
    selectFeatureFlag: () => () => true,
}));

vi.mock('../../selectors/monitor', async () => ({
    ...(await vi.importActual('../../selectors/monitor')),
    selectCanCheckCompromisedPasswords: () => true,
    selectCompromisedPasswordsCache: () => cache,
}));

const login = (name: string, revision: number) => ({
    shareId: 'share',
    itemId: 'xiaomi',
    revision,
    data: {
        type: 'login',
        metadata: { name, note: obfuscate(''), itemUuid: 'uuid' },
        content: {
            itemEmail: obfuscate(''),
            itemUsername: obfuscate(''),
            password: obfuscate('password'),
            urls: [],
            totpUri: obfuscate(''),
            passkeys: [],
        },
        extraFields: [],
    },
});

describe('compromisedPasswordCheck saga', () => {
    let saga: ReturnType<typeof sagaSetup>;
    let task: Task;

    beforeEach(() => {
        vi.clearAllMocks();
        cache = {};
        saga = sagaSetup({});
        task = runSaga(saga.options, compromisedPasswordCheck, {} as any);
    });

    afterEach(() => task.cancel());

    const flagAsCompromised = (item: ReturnType<typeof login>) => {
        cache = { [getItemKey(item)]: { compromised: true, etag: '', revision: item.revision } };
    };

    const renameLocally = async (item: ReturnType<typeof login>, name: string) => {
        const edited = login(name, item.revision + 1);
        const intent = itemEdit.intent({ ...edited.data, shareId: item.shareId, itemId: item.itemId, lastRevision: item.revision } as any);
        saga.options.dispatch({ ...intent, meta: { ...intent.meta, previousItem: item } });
        await saga.nextTick();
        saga.options.dispatch(
            itemEdit.success(intent.meta.request.id, { item: edited, shareId: item.shareId, itemId: item.itemId } as any)
        );
        await saga.nextTick();
    };

    const compromisedUpdates = () => saga.dispatched.filter((action: any) => compromisedPasswordUpdate.match(action));

    test('keeps a compromised login flagged after renaming it', async () => {
        const xiaomi = login('Xiaomi', 1);
        flagAsCompromised(xiaomi);

        await renameLocally(xiaomi, 'Xiaomi account');

        expect(compromisedUpdates()).toEqual([
            compromisedPasswordUpdate({
                item: { shareId: 'share', itemId: 'xiaomi' },
                entry: { compromised: true, etag: '', revision: 2 },
            }),
        ]);
    });

    test('does not flag a login again when its last check was for an older version', async () => {
        flagAsCompromised(login('Xiaomi', 1));
        const changedOnAnotherDevice = login('Xiaomi', 2);

        await renameLocally(changedOnAnotherDevice, 'Xiaomi account');

        expect(compromisedUpdates()).toEqual([]);
    });
});
