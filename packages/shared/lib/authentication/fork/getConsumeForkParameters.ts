import isEnumValue from '@proton/utils/isEnumValue';

import { SessionSource } from '../SessionInterface';
import { getReturnUrlParameter } from '../returnUrl';
import { type ForkPayloadVersion, ForkSearchParameters, type ForkType } from './constants';
import { getValidatedForkType, getValidatedPayloadVersion, getValidatedRawKey } from './validation';

export interface ConsumeForkParameters {
    selector: string;
    state: string;
    key: Uint8Array<ArrayBuffer>;
    persistent: boolean;
    source: SessionSource;
    trusted: boolean;
    payloadVersion: ForkPayloadVersion;
    payloadType: 'offline' | 'default';
    forkType: ForkType | undefined;
    returnUrl?: string;
    roundTripSecret?: string;
}

const getValidatedSource = (string: string | null): SessionSource => {
    if (!string) {
        return SessionSource.Proton;
    }
    const number = Number(string);
    if (isEnumValue(number, SessionSource)) {
        return number;
    }
    return SessionSource.Proton;
};

export const getConsumeForkParameters = (searchParams: URLSearchParams): ConsumeForkParameters | null => {
    const selector = searchParams.get(ForkSearchParameters.Selector) || '';
    const unparsedState = searchParams.get(ForkSearchParameters.State) || '';
    const base64StringKey = searchParams.get(ForkSearchParameters.Base64Key) || '';
    const type = searchParams.get(ForkSearchParameters.ForkType) || '';
    const persistent = searchParams.get(ForkSearchParameters.Persistent) || '';
    const trusted = searchParams.get(ForkSearchParameters.Trusted) || '';
    const payloadVersion = searchParams.get(ForkSearchParameters.PayloadVersion) || '';
    const payloadType = searchParams.get(ForkSearchParameters.PayloadType) || '';
    const source = getValidatedSource(searchParams.get(ForkSearchParameters.Source));

    const [state, roundTripSecret] = unparsedState.slice(0, 100).split('.');
    const key = base64StringKey.length ? getValidatedRawKey(base64StringKey) : undefined;

    if (!selector || !key) {
        return null;
    }

    return {
        state,
        selector,
        key,
        source,
        forkType: getValidatedForkType(type),
        persistent: persistent === '1',
        trusted: trusted === '1',
        payloadVersion: getValidatedPayloadVersion(payloadVersion),
        payloadType: payloadType === 'offline' ? payloadType : 'default',
        returnUrl: getReturnUrlParameter(searchParams),
        roundTripSecret: roundTripSecret || undefined,
    };
};
