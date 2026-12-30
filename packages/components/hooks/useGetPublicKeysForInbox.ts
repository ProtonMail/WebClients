import { useCallback } from 'react';

import { getPublicKeysForInboxThunk } from '@proton/account/publicKeys/publicKeysForInbox';
import type { GetPublicKeysForInbox } from '@proton/account/publicKeys/publicKeysForInbox';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';

/**
 * Get public keys valid in the context of Inbox apps.
 * In particular, internal address keys from external accounts are not returned.
 */
const useGetPublicKeysForInbox = () => {
    const dispatch = useDispatch();
    return useCallback<GetPublicKeysForInbox>(async (args) => dispatch(getPublicKeysForInboxThunk(args)), [dispatch]);
};

export default useGetPublicKeysForInbox;
