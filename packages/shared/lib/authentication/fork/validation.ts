import type { APP_NAMES } from '../../constants';
import { validateEmailAddress } from '../../helpers/email';
import type { ForkPayloadVersion } from './constants';
import {
    DesktopOnlyForkableApps,
    ExtraSessionForkSearchParameters,
    ForkSearchParameters,
    ForkType,
    ForkableApps,
} from './constants';

export const getValidatedApp = (app = ''): APP_NAMES | undefined => {
    if (ForkableApps.has(app as APP_NAMES)) {
        return app as APP_NAMES;
    }
};

export const getValidatedDesktopApp = (app = ''): APP_NAMES | undefined => {
    if (DesktopOnlyForkableApps.has(app as APP_NAMES)) {
        return app as APP_NAMES;
    }
    return getValidatedApp(app);
};

export const getValidatedLocalID = (localID = '') => {
    if (!localID) {
        return;
    }
    if (/^\d+$/.test(localID)) {
        const maybeLocalID = Number(localID);
        if (Number.isInteger(maybeLocalID) && maybeLocalID >= 0 && maybeLocalID <= 100000000) {
            return maybeLocalID;
        }
    }
};

export const getLocalIDForkSearchParameter = (searchParams: URLSearchParams) => {
    const localID = searchParams.get(ForkSearchParameters.LocalID) || '';
    return getValidatedLocalID(localID);
};

export const getValidatedRawKey = (str: string) => {
    try {
        return Uint8Array.fromBase64(str, { alphabet: 'base64url' });
    } catch (e: any) {
        return undefined;
    }
};
export const getValidatedForkType = (str: string) => {
    if (Object.values(ForkType).includes(str as ForkType)) {
        return str as ForkType;
    }
};

export const getValidatedPayloadVersion = (str: string | null): ForkPayloadVersion => {
    if (str === null) {
        return 1;
    }
    const value = Number(str);
    if (value >= 1 && value <= 3) {
        return value as ForkPayloadVersion;
    }
    return 1;
};

export const getEmailSessionForkSearchParameter = (searchParams: URLSearchParams) => {
    const email = searchParams.get(ExtraSessionForkSearchParameters.Email) || '';
    if (validateEmailAddress(email)) {
        return email.toLowerCase();
    }
};
