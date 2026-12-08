import type { WasmGeneratePasskeyResponse } from '@protontech/pass-rust-core/worker';

import { getClientID } from '@proton/shared/lib/apps/helper';
import { getBrowser, getDevice } from '@proton/shared/lib/helpers/browser';

import type { PassConfig } from '../../hooks/usePassConfig';
import type { Passkey, PasskeyCreationData } from '../../types/protobuf/item-v1';
import { getEpoch } from '../../utils/time/epoch';
import type { PasskeyCreateBridgePayload, SanitizedPasskey } from './types';

export const intoPasskeyCreationData = (config: PassConfig): PasskeyCreationData => ({
    osName: getBrowser().name ?? '',
    osVersion: getBrowser().version ?? '',
    deviceName: getDevice().vendor ?? '',
    appVersion: `${getClientID(config.APP_NAME)}@${config.APP_VERSION}`,
});

export const parsePasskey = (passkey: SanitizedPasskey): Passkey => ({
    ...passkey,
    content: Uint8Array.fromBase64(passkey.content),
    credentialId: Uint8Array.fromBase64(passkey.credentialId),
    userHandle: Uint8Array.fromBase64(passkey.userHandle),
    userId: Uint8Array.fromBase64(passkey.userId),
});

/** Strips internal passkey signing state before relaying a create response to the page. */
export const intoPasskeyCreateBridgeResponse = (response: WasmGeneratePasskeyResponse): PasskeyCreateBridgePayload => ({
    credential: response.credential,
});

export const sanitizePasskey = (response: WasmGeneratePasskeyResponse, config: PassConfig): SanitizedPasskey => ({
    keyId: response.key_id,
    content: new Uint8Array(response.passkey).toBase64(),
    domain: response.domain,
    rpId: response.rp_id!,
    rpName: response.rp_name,
    userName: response.user_name,
    userDisplayName: response.user_display_name,
    userId: new Uint8Array(response.user_id).toBase64(),
    createTime: getEpoch(),
    note: '',
    credentialId: new Uint8Array(response.credential_id).toBase64(),
    userHandle: new Uint8Array(response.user_handle ?? []).toBase64(),
    creationData: intoPasskeyCreationData(config),
});
