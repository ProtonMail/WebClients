import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import { addressKeysThunk } from '@proton/account/addressKeys';
import { addressesThunk } from '@proton/account/addresses';
import { deleteAuthDevice } from '@proton/account/sso/authDevice';
import { type AuthDeviceOutput, AuthDeviceState } from '@proton/account/sso/device';
import {
    activateAuthDevice,
    decryptAuthDeviceActivation,
    getAuthDeviceActivation,
    validateAuthDevice,
} from '@proton/account/sso/deviceConfirm';
import { userThunk } from '@proton/account/user';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { deleteAllOtherAuthDeviceConfig, rejectAuthDeviceConfig } from '@proton/shared/lib/api/authDevice';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';

import { type AuthDevicesState, authDeviceActions } from './authDevices';

export const confirmPendingAuthDevice = ({
    pendingAuthDevice,
    confirmationCode,
}: {
    confirmationCode: string;
    pendingAuthDevice: AuthDeviceOutput;
}): ThunkAction<Promise<void>, AuthDevicesState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const addresses = await dispatch(addressesThunk());
        const activation = getAuthDeviceActivation({ addresses, pendingAuthDevice });
        const addressKeys = await dispatch(addressKeysThunk({ addressID: activation.address.ID }));
        const deviceSecretData = await decryptAuthDeviceActivation({
            deviceID: pendingAuthDevice.ID,
            addressKeys,
            token: activation.token,
        });
        validateAuthDevice({ pendingAuthDevice, deviceSecretData, confirmationCode });

        const api = getSilentApi(extra.api);
        const keyPassword = extra.authentication.getPassword();

        await activateAuthDevice({ api, pendingAuthDevice, deviceSecretData, keyPassword });
        dispatch(
            authDeviceActions.updateAuthDevice({
                ID: pendingAuthDevice.ID,
                State: AuthDeviceState.Active,
            })
        );
    };
};

export const rejectAuthDevice = ({
    pendingAuthDevice,
    type,
}: {
    pendingAuthDevice: AuthDeviceOutput;
    type: 'reject' | 'delete';
}): ThunkAction<Promise<void>, AuthDevicesState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const api = getSilentApi(extra.api);
        if (type === 'delete') {
            const user = await dispatch(userThunk());
            await deleteAuthDevice({ user, api, deviceID: pendingAuthDevice.ID });
            dispatch(authDeviceActions.removeAuthDevice(pendingAuthDevice));
        } else {
            await api(rejectAuthDeviceConfig(pendingAuthDevice.ID));
            dispatch(
                authDeviceActions.updateAuthDevice({
                    ID: pendingAuthDevice.ID,
                    State: AuthDeviceState.Rejected,
                })
            );
        }
    };
};

export const deleteAllOtherAuthDevice = ({
    currentAuthDevice,
}: {
    currentAuthDevice: AuthDeviceOutput;
}): ThunkAction<Promise<void>, AuthDevicesState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const api = getSilentApi(extra.api);
        await api(deleteAllOtherAuthDeviceConfig());
        dispatch(authDeviceActions.removeAllOtherAuthDevice(currentAuthDevice));
    };
};
