import { call, fork, put, race, select, take, takeEvery } from 'redux-saga/effects';

import { api } from '../../../lib/api/api';
import { getItemKey } from '../../../lib/items/item.utils';
import { checkPasswordCompromised } from '../../../lib/monitor/compromised-password.request';
import { hasPasswordChanged } from '../../../lib/monitor/monitor.utils';
import type { CompromisedPasswordEntry } from '../../../lib/monitor/types';
import { isOnline } from '../../../lib/network/connectivity.utils';
import { PassFeature } from '../../../types/api/features';
import type { ItemRevision } from '../../../types/data/items';
import { logger } from '../../../utils/logger';
import { deobfuscate } from '../../../utils/obfuscate/xor';
import { importItemsProgress } from '../../actions/creators/import';
import { itemCreate, itemEdit } from '../../actions/creators/item';
import { checkCompromisedPasswordForItem, compromisedPasswordUpdate } from '../../actions/creators/monitor';
import type { ItemEditIntentAction } from '../../middleware/item-edit.middleware';
import { selectItem } from '../../selectors/items';
import { selectCanCheckCompromisedPasswords, selectCompromisedPasswordsCache } from '../../selectors/monitor';
import { selectFeatureFlag } from '../../selectors/user';
import type { RootSagaOptions } from '../../types';

function* isEnabled(): Generator<any, boolean, any> {
    const enabled: boolean = yield select(selectFeatureFlag(PassFeature.PassCompromisedPasswords));
    if (!enabled) return false;

    return yield select(selectCanCheckCompromisedPasswords);
}

function* checkItem(item: ItemRevision): Generator<any, void, any> {
    try {
        if (!isOnline(api.getState())) return;
        if (item.data.type !== 'login') return;

        const password = deobfuscate(item.data.content.password);
        if (!password) return;

        const check: Awaited<ReturnType<typeof checkPasswordCompromised>> = yield call(checkPasswordCompromised, password);
        if (check.status === 'not-modified') return;

        const entry: CompromisedPasswordEntry = {
            compromised: check.compromised,
            etag: check.etag,
            revision: item.revision,
        };
        yield put(compromisedPasswordUpdate({ item: { shareId: item.shareId, itemId: item.itemId }, entry }));
    } catch (err) {
        logger.warn('[Monitor::CompromisedPassword] background check failed', err);
    }
}

function* onItemCreateSuccess({ payload }: ReturnType<typeof itemCreate.success>): Generator<any, void, any> {
    if (!(yield call(isEnabled))) return;
    yield fork(checkItem, payload.item);
}

function* onItemEditIntent({ payload: editIntent, meta }: ItemEditIntentAction): Generator<any, void, any> {
    if (editIntent.type !== 'login') return;
    if (!(yield call(isEnabled))) return;

    const { itemId } = editIntent;

    const { success } = yield race({
        success: take((action: any) => itemEdit.success.match(action) && action.payload.itemId === itemId),
        failure: take((action: any) => itemEdit.failure.match(action) && action.payload.itemId === itemId),
    });

    if (!success) return;

    const { item } = success.payload;
    if (item.data.type !== 'login') return;

    const passwordChanged = !meta.previousItem || hasPasswordChanged(meta.previousItem.data, editIntent);
    if (passwordChanged) {
        yield fork(checkItem, item);
        return;
    }

    const cache: ReturnType<typeof selectCompromisedPasswordsCache> = yield select(selectCompromisedPasswordsCache);
    const prior = cache[getItemKey(item)];
    if (prior && prior.revision === meta.previousItem?.revision) {
        yield put(
            compromisedPasswordUpdate({
                item: { shareId: item.shareId, itemId: item.itemId },
                entry: { ...prior, revision: item.revision },
            })
        );
    }
}

function* onImportProgress({ payload }: ReturnType<typeof importItemsProgress>): Generator<any, void, any> {
    if (!(yield call(isEnabled))) return;
    for (const item of payload.items) yield fork(checkItem, item);
}

function* onCheckCompromisedForItem({ payload }: ReturnType<typeof checkCompromisedPasswordForItem>): Generator<any, void, any> {
    if (!(yield call(isEnabled))) return;

    const item: ReturnType<ReturnType<typeof selectItem>> = yield select(selectItem(payload.shareId, payload.itemId));
    if (!item) return;

    yield call(checkItem, item);
}

export default function* watcher(_: RootSagaOptions) {
    yield takeEvery(itemCreate.success.match, onItemCreateSuccess);
    yield takeEvery(itemEdit.intent.match, onItemEditIntent);
    yield takeEvery(importItemsProgress.match, onImportProgress);
    yield takeEvery(checkCompromisedPasswordForItem.match, onCheckCompromisedForItem);
}
