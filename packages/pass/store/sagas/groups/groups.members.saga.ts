import { getGroupMembers as fetchGroupMembers } from '../../../lib/groups/groups.requests';
import { logger } from '../../../utils/logger';
import { getGroupMembers } from '../../actions/creators/groups';
import { createRequestSaga } from '../../request/sagas';

export default createRequestSaga({
    actions: getGroupMembers,
    call: async (groupId) => {
        try {
            return await fetchGroupMembers(groupId);
        } catch (err) {
            logger.warn(`[Groups] Failed loading members of group ${groupId}`, err);
            throw err;
        }
    },
});
