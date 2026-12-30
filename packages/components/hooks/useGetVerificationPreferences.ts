import { useCallback } from 'react';

import { getVerificationPreferencesThunk } from '@proton/account/publicKeys/verificationPreferences';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';

/**
 * Given an email address and the user mail settings, return the verification preferences for verifying messages
 * from that email address.
 */
const useGetVerificationPreferences = () => {
    const dispatch = useDispatch();
    return useCallback(
        (args: Parameters<typeof getVerificationPreferencesThunk>[0]) =>
            dispatch(getVerificationPreferencesThunk(args)),
        [dispatch]
    );
};

export default useGetVerificationPreferences;
