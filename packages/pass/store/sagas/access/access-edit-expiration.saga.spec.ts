import type { Task } from 'redux-saga';
import { runSaga } from 'redux-saga';

import noop from '@proton/utils/noop';

import { MIN_MAX_BATCH_PER_REQUEST } from '../../../constants';
import { AccessTarget } from '../../../lib/access/types';
import * as shareRequests from '../../../lib/shares/share.requests';
import { ShareRole, ShareType } from '../../../types/data/shares';
import { logger } from '../../../utils/logger';
import { sagaSetup } from '../../../utils/tests/saga';
import { shareBulkEditExpirationFailure, shareBulkEditExpirationIntent } from '../../actions/creators/access';
import accessEditExpirationSaga from './access-edit-expiration.saga';

vi.mock('../../../lib/shares/share.requests', async () => ({
    ...(await vi.importActual('../../../lib/shares/share.requests')),
    editMemberAccess: vi.fn(),
}));

const editMemberAccess = vi.mocked(shareRequests.editMemberAccess);
vi.spyOn(logger, 'warn').mockImplementation(noop);

const shareId = 'share-1';
const owner = { shareId: 'user-owner', owner: true, shareRoleId: ShareRole.MANAGER, targetType: ShareType.Vault };
const admin = { shareId: 'user-admin', owner: false, shareRoleId: ShareRole.MANAGER, targetType: ShareType.Vault };
const viewer = { shareId: 'user-viewer', owner: false, shareRoleId: ShareRole.READ, targetType: ShareType.Vault };
const editor = { shareId: 'user-editor', owner: false, shareRoleId: ShareRole.WRITE, targetType: ShareType.Vault };

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('access-edit-expiration saga', () => {
    let saga: ReturnType<typeof sagaSetup>;
    let task: Task;

    const run = (expireTime: number | null) => {
        saga.options.dispatch(shareBulkEditExpirationIntent({ shareId, target: AccessTarget.Vault, expireTime }));
        return flush().then(() => saga.dispatched);
    };

    beforeEach(() => {
        vi.clearAllMocks();
        editMemberAccess.mockResolvedValue({} as any);

        saga = sagaSetup({ access: { [shareId]: { members: [owner, admin, viewer, editor], invites: [], newUserInvites: [] } } });
        task = runSaga(saga.options, accessEditExpirationSaga);
    });

    afterEach(() => task.cancel());

    test('only edits non-owner, non-admin members, without sending their role', async () => {
        await run(123);

        expect(editMemberAccess).toHaveBeenCalledTimes(2);
        const calls = editMemberAccess.mock.calls.map(([intent]) => intent);
        expect(calls).toEqual([
            expect.objectContaining({ userShareId: viewer.shareId, expireTime: 123 }),
            expect.objectContaining({ userShareId: editor.shareId, expireTime: 123 }),
        ]);
        calls.forEach((intent) => expect(intent).not.toHaveProperty('shareRoleId'));
    });

    test('only edits members matching the dispatched target, when the share has both item and vault members', async () => {
        const itemViewer = {
            shareId: 'user-item-viewer',
            owner: false,
            shareRoleId: ShareRole.READ,
            targetType: ShareType.Item,
        };
        task.cancel();
        saga = sagaSetup({
            access: { [shareId]: { members: [owner, viewer, itemViewer], invites: [], newUserInvites: [] } },
        });
        task = runSaga(saga.options, accessEditExpirationSaga);

        saga.options.dispatch(shareBulkEditExpirationIntent({ shareId, target: AccessTarget.Item, expireTime: 123 }));
        await flush();

        expect(editMemberAccess).toHaveBeenCalledTimes(1);
        expect(editMemberAccess).toHaveBeenCalledWith(expect.objectContaining({ userShareId: itemViewer.shareId }));
    });

    test('dispatches success with the edited member ids', async () => {
        const dispatched = await run(123);

        expect(dispatched).toContainEqual(
            expect.objectContaining({
                payload: expect.objectContaining({
                    expireTime: 123,
                    userShareIds: expect.arrayContaining([viewer.shareId, editor.shareId]),
                    targetCount: 2,
                }),
            })
        );
    });

    test('can remove an expiration by passing `null`', async () => {
        await run(null);
        expect(editMemberAccess).toHaveBeenCalledWith(expect.objectContaining({ expireTime: null }));
    });

    test('dispatches failure when every request rejects', async () => {
        editMemberAccess.mockRejectedValue(new Error('boom'));
        const dispatched = await run(123);

        expect(dispatched).toContainEqual(expect.objectContaining({ type: shareBulkEditExpirationFailure.type }));
    });

    test('dispatches success with only the members whose request actually succeeded, when some fail', async () => {
        editMemberAccess.mockImplementation(({ userShareId }) =>
            userShareId === editor.shareId ? Promise.reject(new Error('boom')) : Promise.resolve({} as any)
        );

        const dispatched = await run(123);

        expect(dispatched).toContainEqual(
            expect.objectContaining({
                payload: expect.objectContaining({ userShareIds: [viewer.shareId], targetCount: 2 }),
            })
        );
    });

    test('logs the failing member when a request rejects', async () => {
        editMemberAccess.mockImplementation(({ userShareId }) =>
            userShareId === editor.shareId ? Promise.reject(new Error('boom')) : Promise.resolve({} as any)
        );

        await run(123);

        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(editor.shareId));
    });

    test('never runs more than `MIN_MAX_BATCH_PER_REQUEST` requests at once, with hundreds of members', async () => {
        const memberCount = MIN_MAX_BATCH_PER_REQUEST * 3 + 1;
        const manyMembers = Array.from({ length: memberCount }, (_, i) => ({
            shareId: `user-${i}`,
            owner: false,
            shareRoleId: ShareRole.READ,
            targetType: ShareType.Vault,
        }));
        task.cancel();
        saga = sagaSetup({ access: { [shareId]: { members: manyMembers, invites: [], newUserInvites: [] } } });
        task = runSaga(saga.options, accessEditExpirationSaga);

        let inFlight = 0;
        let maxInFlight = 0;
        editMemberAccess.mockImplementation(
            () =>
                new Promise((resolve) => {
                    maxInFlight = Math.max(maxInFlight, ++inFlight);
                    setTimeout(() => {
                        inFlight--;
                        resolve({} as any);
                    }, 0);
                })
        );

        await run(123);
        for (let i = 0; i < 6; i++) await flush();

        expect(editMemberAccess).toHaveBeenCalledTimes(memberCount);
        expect(maxInFlight).toBeGreaterThan(1);
        expect(maxInFlight).toBeLessThanOrEqual(MIN_MAX_BATCH_PER_REQUEST);
    });
});
