import { put, select, takeEvery } from 'redux-saga/effects';

import { MIN_MAX_BATCH_PER_REQUEST } from '../../../constants';
import { isItemTarget, isVaultTarget } from '../../../lib/access/access.predicates';
import { type AccessItem, AccessTarget } from '../../../lib/access/types';
import { editMemberAccess } from '../../../lib/shares/share.requests';
import { ShareRole } from '../../../types/data/shares';
import type { Maybe } from '../../../types/utils';
import { getErrorMessage } from '../../../utils/errors/get-error-message';
import { truthy } from '../../../utils/fp/predicates';
import { pool } from '../../../utils/fp/promises';
import { logger } from '../../../utils/logger';
import {
    shareBulkEditExpirationFailure,
    shareBulkEditExpirationIntent,
    shareBulkEditExpirationSuccess,
} from '../../actions/creators/access';
import { syncAccess } from '../../actions/creators/polling';
import { selectAccess } from '../../selectors/access';

function* bulkEditExpirationWorker({ payload, meta: { request } }: ReturnType<typeof shareBulkEditExpirationIntent>) {
    try {
        const { shareId, itemId, target, expireTime } = payload;
        const access: AccessItem = yield select(selectAccess(shareId, itemId));
        const matchesTarget = target === AccessTarget.Item ? isItemTarget : isVaultTarget;
        const targets = access.members.filter(
            (member) => matchesTarget(member) && !member.owner && member.shareRoleId !== ShareRole.MANAGER
        );

        const results: Maybe<string>[] = yield pool(targets, MIN_MAX_BATCH_PER_REQUEST, ({ shareId: userShareId }) =>
            editMemberAccess({ shareId, itemId, target, userShareId, expireTime })
                .then(() => userShareId)
                .catch((err) => {
                    logger.warn(`[Saga::BulkEditExpiration] Failed to update member ${userShareId} (${getErrorMessage(err)})`);
                    return undefined;
                })
        );

        const userShareIds = results.filter(truthy);
        if (targets.length > 0 && userShareIds.length === 0) throw new Error('Failed to update any member');

        yield put(shareBulkEditExpirationSuccess(request.id, { ...payload, userShareIds, targetCount: targets.length }));
        yield put(syncAccess(payload));
    } catch (err) {
        yield put(shareBulkEditExpirationFailure(request.id, err));
    }
}

export default function* watcher() {
    yield takeEvery(shareBulkEditExpirationIntent.match, bulkEditExpirationWorker);
}
