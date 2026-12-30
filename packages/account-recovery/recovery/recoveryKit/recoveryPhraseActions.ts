import { generateKeySalt } from '@protontech/crypto/srp';
import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { AddressesState } from '@proton/account/addresses';
import type { OrganizationState } from '@proton/account/organization';
import { selectMnemonicData } from '@proton/account/recovery/mnemonic';
import { type UserState, userThunk } from '@proton/account/user';
import { type UserKeysState, userKeysThunk } from '@proton/account/userKeys';
import type { UserSettingsState } from '@proton/account/userSettings';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import {
    type SetMnemonicPhrasePayload,
    reactivateMnemonicPhrase,
    updateMnemonicPhrase,
} from '@proton/shared/lib/api/settingsMnemonic';
import { mnemonicToBase64RandomBytes } from '@proton/shared/lib/mnemonic/bip39Wrapper';
import { generateMnemonicPayload } from '@proton/shared/lib/mnemonic/helpers';

import { type DeferredMnemonicData, generateDeferredMnemonicData } from './generateDeferredMnemonicData';

type RequiredState = UserState & UserSettingsState & UserKeysState & AddressesState & OrganizationState;

export const generateRecoveryKitData = (): ThunkAction<
    Promise<DeferredMnemonicData>,
    RequiredState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, getState, extra) => {
        const createMnemonicData = selectMnemonicData(getState());
        const api = extra.api;

        const data = await generateDeferredMnemonicData({
            api,
            emailAddress: createMnemonicData.emailAddress,
            username: createMnemonicData.username,
            getUserKeys: () => dispatch(userKeysThunk()),
        });
        if (!data) {
            throw new Error('Failed to prepare recovery kit data');
        }
        return data;
    };
};

const sendRecoveryPhrasePayload = (
    payload: SetMnemonicPhrasePayload,
    persistPasswordScope: boolean
): ThunkAction<Promise<void>, RequiredState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const api = extra.api;
        const createMnemonicData = selectMnemonicData(getState());

        if (!createMnemonicData.callReactivateEndpoint) {
            await api(updateMnemonicPhrase({ ...payload, PersistPasswordScope: persistPasswordScope }));
        } else {
            await api(reactivateMnemonicPhrase({ ...payload, PersistPasswordScope: persistPasswordScope }));
        }

        // Update the user's mnemnonic state to the latest
        await dispatch(userThunk({ cache: CacheType.None }));
    };
};

export const setRecoveryPhrase = (
    recoveryPhraseData: DeferredMnemonicData,
    persistPasswordScope: boolean = false
): ThunkAction<Promise<DeferredMnemonicData>, RequiredState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch) => {
        await dispatch(sendRecoveryPhrasePayload(recoveryPhraseData.payload, persistPasswordScope));

        return {
            ...recoveryPhraseData,
            hasSentPayload: true,
        };
    };
};

/**
 * Re-encrypts the current user keys with a recovery phrase the user already has, e.g. after new user keys were added.
 */
export const keepRecoveryPhrase = (
    recoveryPhrase: string
): ThunkAction<Promise<void>, RequiredState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const payload = await generateMnemonicPayload({
            randomBytes: await mnemonicToBase64RandomBytes(recoveryPhrase),
            salt: generateKeySalt(),
            userKeys: await dispatch(userKeysThunk()),
            api: extra.api,
            username: selectMnemonicData(getState()).username,
        });
        await dispatch(sendRecoveryPhrasePayload(payload, false));
    };
};
