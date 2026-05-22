import { select, takeLatest } from 'redux-saga/effects';

import { intoNativeAutofillLogins } from '../../lib/native-autofill/utils';
import type { ItemRevision } from '../../types';
import { syncSuccess } from '../actions';
import { selectAllLoginItems } from '../selectors';
import type { PassSaga, RootSagaOptions } from '../types';

function* indexLoginsOnSync({ getDesktopBridge }: RootSagaOptions): Generator {
    if (BUILD_TARGET !== 'darwin') return;
    const logins = (yield select(selectAllLoginItems)) as ItemRevision<'login'>[];
    void getDesktopBridge?.()?.nativeMacOsIndexLogins(intoNativeAutofillLogins(logins));
}

export const DESKTOP_SAGAS: PassSaga[] = [
    function* desktopSagas(options: RootSagaOptions) {
        yield takeLatest(syncSuccess.match, indexLoginsOnSync, options);
    },
];
