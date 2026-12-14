import { AccessTarget } from '../../../lib/access/types';
import { shareBulkEditExpirationIntent, shareBulkEditExpirationSuccess } from './access';

const basePayload = { shareId: 'share-1', target: AccessTarget.Vault, expireTime: 123 };

describe('shareBulkEditExpirationIntent', () => {
    test('uses a distinct request id per target for the same share and item', () => {
        const payload = { ...basePayload, itemId: 'item-1' };
        const vault = shareBulkEditExpirationIntent({ ...payload, target: AccessTarget.Vault });
        const item = shareBulkEditExpirationIntent({ ...payload, target: AccessTarget.Item });

        expect(vault.meta.request.id).not.toEqual(item.meta.request.id);
    });
});

describe('shareBulkEditExpirationSuccess', () => {
    test('shows a plain success notification when every member was updated', () => {
        const action = shareBulkEditExpirationSuccess('req-1', {
            ...basePayload,
            userShareIds: ['a', 'b'],
            targetCount: 2,
        });

        expect(action.meta.notification).toMatchObject({ type: 'info', text: "Members' access expiration updated" });
    });

    test('shows a partial-failure warning naming how many members were updated', () => {
        const action = shareBulkEditExpirationSuccess('req-1', {
            ...basePayload,
            userShareIds: ['a'],
            targetCount: 2,
        });

        expect(action.meta.notification).toMatchObject({ type: 'warning', text: 'Updated 1 of 2 members' });
    });
});
