import { put, select, takeEvery } from 'redux-saga/effects';
import { c } from 'ttag';

import { AccessTarget } from '../../../lib/access/types';
import { getPrimaryPublicKeyForEmail } from '../../../lib/auth/address';
import { createNewUserInvites, createUserInvites } from '../../../lib/invites/invite.requests';
import type { InviteBatchResult } from '../../../lib/invites/invite.utils';
import { concatInviteResults } from '../../../lib/invites/invite.utils';
import { createTelemetryEvent } from '../../../lib/telemetry/utils';
import { UserPassPlan } from '../../../types/api/plan';
import type { InviteMemberDTO, InviteUserDTO } from '../../../types/data/invites.dto';
import type { ItemRevision } from '../../../types/data/items';
import { ShareRole } from '../../../types/data/shares';
import { TelemetryEventName, TelemetryItemType, TelemetryTargetType } from '../../../types/data/telemetry';
import type { Maybe } from '../../../types/utils';
import { partition } from '../../../utils/array/partition';
import { inviteBatchCreateFailure, inviteBatchCreateIntent, inviteBatchCreateSuccess } from '../../actions/creators/invite';
import { syncAccess } from '../../actions/creators/polling';
import { selectAccessMembers } from '../../selectors/access';
import { selectItem } from '../../selectors/items';
import { selectPassPlan } from '../../selectors/user';
import type { RootSagaOptions } from '../../types';

function* createInviteWorker(
    { onNotification, getTelemetry }: RootSagaOptions,
    { payload, meta: { request } }: ReturnType<typeof inviteBatchCreateIntent>
) {
    const count = payload.members.length;
    const plan: UserPassPlan = yield select(selectPassPlan);
    const b2b = plan === UserPassPlan.BUSINESS;

    try {
        const shareId = payload.shareId;
        const itemId: Maybe<string> = payload.target === AccessTarget.Item ? payload.itemId : undefined;

        /** Filter out members that may be already invited or members of the vault */
        const currentMembers: Set<string> = yield select(selectAccessMembers(shareId, itemId));
        const members = payload.members.filter(({ value }) => !currentMembers.has(value.email));

        /** resolve each member's public key: if the member is not a
         * proton user, `publicKey` will be `undefined` and we should
         * treat it as as a new user invite */
        const membersDTO: InviteMemberDTO[] = yield Promise.all(
            members.map<Promise<InviteMemberDTO>>(async ({ value: { email, role, hideSensitiveContent, expirationTime } }) => ({
                email: email,
                publicKey: await getPrimaryPublicKeyForEmail(email),
                role,
                hideSensitiveContent: role === ShareRole.READ ? hideSensitiveContent : false,
                expirationTime: role === ShareRole.MANAGER ? null : expirationTime,
            }))
        );

        const [users, newUsers] = partition(
            membersDTO /** split existing users from new users  */,
            (dto): dto is InviteUserDTO => 'publicKey' in dto && dto.publicKey !== undefined
        );

        const item: Maybe<ItemRevision> = itemId ? yield select(selectItem(shareId, itemId)) : undefined;
        const folderId = item?.folderId ?? null;

        const failedUsers: InviteBatchResult[] = yield createUserInvites(shareId, itemId, users, b2b, folderId);
        const failedNewUsers: InviteBatchResult[] = yield createNewUserInvites(shareId, itemId, newUsers, b2b);
        const results = concatInviteResults(failedUsers.concat(failedNewUsers));

        const totalFailure = !results.ok && results.failed.length === members.length;
        const batchFailures = results.ok ? 0 : results.failed.length;
        const hasFailures = !results.ok && batchFailures > 0;
        const invitesCount = members.length - batchFailures;

        if (totalFailure) throw new Error(results.error ?? 'Unknown error');

        if (hasFailures) {
            onNotification?.({
                type: 'error',
                text:
                    // Translator: list of failed invited emails is appended
                    c('Warning').t`Could not send invitations to the following addresses:` +
                    ` ${results.failed.join(', ')}. ${results.error}`,
            });
        }

        yield put(inviteBatchCreateSuccess(request.id, { shareId, itemId, count: invitesCount }));
        yield put(syncAccess(payload));

        const telemetry = getTelemetry();
        const dimensions = item
            ? { type: TelemetryTargetType.item as const, itemType: TelemetryItemType[item.data.type], extensionBrowser: BUILD_TARGET }
            : { type: TelemetryTargetType.vault as const, extensionBrowser: BUILD_TARGET };
        void telemetry?.push(createTelemetryEvent(TelemetryEventName.PassInviteCreate, {}, dimensions));
    } catch (error: unknown) {
        yield put(inviteBatchCreateFailure(request.id, error, count));
    }
}

export default function* watcher(options: RootSagaOptions) {
    yield takeEvery(inviteBatchCreateIntent.match, createInviteWorker, options);
}
