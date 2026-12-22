import type { APP_NAMES } from '../../constants';
import { getSecondLevelDomain } from '../../helpers/url';
import { getValidatedProtonProtocol } from './getValidatedProtonProtocol';

export const getIsLocalhostRedirectUrl = ({ protocol, hostname }: URL) => {
    return protocol === 'http:' && hostname === 'localhost';
};

/** A redirect url's validation: which screen the user confirms it on, when it leaves the app's host. */
export interface ValidatedRedirectUrl {
    readonly url: URL;
    /** A proton:// app or localhost, see `ForkDestination` for where the fork then lands */
    readonly consent: 'desktop' | 'redirect' | undefined;
}

const getIsSameDomainRedirectUrl = (redirectUrl: URL, url: URL) =>
    redirectUrl.protocol === 'https:' &&
    redirectUrl.port === url.port &&
    getSecondLevelDomain(redirectUrl.hostname) === getSecondLevelDomain(url.hostname) &&
    // The same hostname or its `new-` prefixed one
    (`new-${url.hostname}` === redirectUrl.hostname || url.hostname === redirectUrl.hostname);

/** The redirect url, if its host may receive the fork; `url` is the app's fork url, whose hostname it is checked against. */
export const getValidatedRedirectUrl = ({
    redirectUrl,
    app,
    url,
}: {
    redirectUrl: URL;
    url: URL;
    app: APP_NAMES;
}): ValidatedRedirectUrl | undefined => {
    if (getIsSameDomainRedirectUrl(redirectUrl, url)) {
        return { url: new URL(redirectUrl), consent: undefined };
    }
    if (getValidatedProtonProtocol(app, redirectUrl.href)) {
        return { url: new URL(redirectUrl), consent: 'desktop' };
    }
    if (getIsLocalhostRedirectUrl(redirectUrl)) {
        return { url: new URL(redirectUrl), consent: 'redirect' };
    }
};
