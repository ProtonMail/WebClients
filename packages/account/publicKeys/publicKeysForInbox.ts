import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ApiKeysConfig } from '@proton/key-transparency/interfaces';
import getPublicKeysEmailHelper from '@proton/key-transparency/keys/getPublicKeysEmailHelper';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { MINUTE } from '@proton/shared/lib/constants';
import { type Record, getPromiseValue } from '@proton/shared/lib/models/cache';

import type { KtState } from '../kt';
import { getKTUserContext } from '../kt/actions';
import type { UserState } from '../user';
import type { UserKeysState } from '../userKeys';

export type GetPublicKeysForInbox = ({
    email,
    lifetime,
    internalKeysOnly,
    includeInternalKeysWithE2EEDisabledForMail,
}: {
    email: string;
    lifetime?: number;
    internalKeysOnly?: boolean;
    /**
     * Whether to return internal keys which cannot be used for email encryption, as the owner has disabled E2EE.
     * These keys may still be used for e.g. calendar sharing or message verification.
     **/
    includeInternalKeysWithE2EEDisabledForMail?: boolean;
}) => Promise<ApiKeysConfig>;

const DEFAULT_LIFETIME = 30 * MINUTE;

const cache = new Map<string, Record<ApiKeysConfig>>();

/**
 * Get public keys valid in the context of Inbox apps.
 * In particular, internal address keys from external accounts are not returned.
 */
export const getPublicKeysForInboxThunk = ({
    email,
    lifetime = DEFAULT_LIFETIME,
    internalKeysOnly,
    includeInternalKeysWithE2EEDisabledForMail,
}: Parameters<GetPublicKeysForInbox>[0]): ThunkAction<
    ReturnType<GetPublicKeysForInbox>,
    KtState & UserState & UserKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, getState, extra) => {
        const { api } = extra;
        const ktUserContext = await dispatch(getKTUserContext());
        const miss = () =>
            getPublicKeysEmailHelper({
                email,
                internalKeysOnly,
                includeInternalKeysWithE2EEDisabledForMail,
                api,
                ktUserContext,
                silence: true,
                noCache: lifetime === 0,
            });
        const cacheEntryID = `${email},${ktUserContext.ktActivation},${internalKeysOnly},${includeInternalKeysWithE2EEDisabledForMail}`;
        return getPromiseValue(cache, cacheEntryID, miss, lifetime);
    };
};
