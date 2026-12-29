import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';

import { type AddressKeysState, dispatchGetAllAddressesKeys } from '../addressKeys';
import { userKeysThunk } from '../userKeys';
import { type InactiveKeysState, selectKeyReactivationRequests } from './index';

export type HasLockedData = 'yes' | 'no' | 'unknown';

/** Whether some of the user's data is locked right now. Decrypts every key first, since the key thunks fill in the inactive keys. */
export const checkHasLockedDataThunk = (): ThunkAction<
    Promise<HasLockedData>,
    AddressKeysState & InactiveKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, getState) => {
        try {
            // In this order, because changed user keys make the address keys get decrypted again.
            await dispatch(userKeysThunk());
            await dispatchGetAllAddressesKeys(dispatch);
            return selectKeyReactivationRequests(getState()).length > 0 ? 'yes' : 'no';
        } catch {
            return 'unknown';
        }
    };
};
