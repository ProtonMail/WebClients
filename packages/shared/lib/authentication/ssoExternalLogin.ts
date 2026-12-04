import { MINUTE } from '../constants';
import { getItem, removeItem, setItem } from '../helpers/sessionStorage';

export class ExternalSSOError extends Error {}

/**
 * A Cross-Origin-Opener-Policy header on a page of the identity provider cuts the provider tab off from its opener:
 * `window.opener` is null and `tab.closed` is true. The provider tab keeps its copy of the opener's session storage, so
 * it finds this id there and sends the result back over a same-origin broadcast channel. The id ties the result to
 * the tab that opened the provider tab.
 */
const channelName = 'proton-external-sso';
const channelIdKey = 'sso-channel-id';

interface ExternalSSOResult {
    uid: string;
    token: string;
}

const getResult = (data: any): ExternalSSOResult | undefined => {
    if (data?.action === 'sso' && data.payload) {
        return { uid: data.payload.uid, token: data.payload.token };
    }
};

export const handleExternalSSOLogin = ({
    token,
    signal,
    finalRedirectBaseUrl,
}: {
    token: string;
    signal: AbortSignal;
    finalRedirectBaseUrl?: string;
}) => {
    if (!token) {
        throw new Error('Unexpected response');
    }

    const url = new URL(`${window.location.origin}/api/auth/sso/${token}`);

    if (finalRedirectBaseUrl) {
        url.searchParams.set('FinalRedirectBaseUrl', finalRedirectBaseUrl);
    }

    // eslint-disable-next-line compat/compat -- checked, without it only window.opener works (Safari < 15.4)
    const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(channelName);
    const channelId = crypto.getRandomValues(new Uint8Array(16)).toBase64({ alphabet: 'base64url', omitPadding: true });
    if (channel) {
        // Set before opening, the provider tab gets a copy
        setItem(channelIdKey, channelId);
    }

    const tab = window.open(url);

    if (!tab) {
        channel?.close();
        removeItem(channelIdKey);
        throw new ExternalSSOError('Unable to open tab');
    }

    return new Promise<ExternalSSOResult>((resolve, reject) => {
        let openHandle: ReturnType<typeof setInterval> | undefined = undefined;
        let timeoutHandle: ReturnType<typeof setTimeout> | undefined = undefined;
        let reset: () => void;

        // Cut off by COOP, the provider tab reads as closed while the user is still in it, and stays so if they come
        // back here before finishing. From then on only the result, a cancel or the timeout end the wait.
        let cutOff = false;
        const assertOpen = () => {
            if (!tab.closed) {
                return;
            }
            if (!document.hasFocus()) {
                cutOff = true;
            } else if (!cutOff) {
                reset();
                reject(new ExternalSSOError('Process closed'));
            }
        };

        const done = (result: ExternalSSOResult) => {
            resolve(result);
            reset();
            tab.close();
        };

        const onMessage = (event: MessageEvent) => {
            if (event.source !== tab || event.origin !== window.location.origin) {
                return;
            }

            const result = getResult(event.data);
            if (result) {
                done(result);
            }
        };

        const onChannelMessage = (event: MessageEvent) => {
            if (event.data?.id !== channelId) {
                return;
            }

            const result = getResult(event.data);
            if (result) {
                channel?.postMessage({ action: 'sso-received', id: channelId });
                done(result);
            }
        };

        const abort = () => {
            reset();
            tab.close();
            reject(new ExternalSSOError('Process aborted'));
        };

        reset = () => {
            clearTimeout(timeoutHandle);
            clearInterval(openHandle);
            window.removeEventListener('message', onMessage, false);
            window.removeEventListener('focus', assertOpen);
            channel?.close();
            removeItem(channelIdKey);
            signal.removeEventListener('abort', abort);
        };

        signal.addEventListener('abort', abort);
        window.addEventListener('message', onMessage, false);
        channel?.addEventListener('message', onChannelMessage);
        // Without waiting for the next check, once the user is back from a closed provider tab
        window.addEventListener('focus', assertOpen);
        openHandle = setInterval(() => {
            assertOpen();
        }, 2500);
        timeoutHandle = setTimeout(() => {
            abort();
        }, 10 * MINUTE);
    });
};

/**
 * For the provider tab without an opener: sends the result to the tab that opened it over the broadcast channel.
 * Resolves true once that tab confirms it has it, false when this tab wasn't opened for that or nobody answers.
 */
export const sendExternalSSOResult = async (result: ExternalSSOResult, timeout = 2000) => {
    const id = getItem(channelIdKey);
    removeItem(channelIdKey);
    if (!id) {
        return false;
    }

    // eslint-disable-next-line compat/compat -- the opener only sets the id where BroadcastChannel exists
    const channel = new BroadcastChannel(channelName);
    try {
        return await new Promise<boolean>((resolve) => {
            const timeoutHandle = setTimeout(() => resolve(false), timeout);
            channel.addEventListener('message', (event) => {
                if (event.data?.action === 'sso-received' && event.data.id === id) {
                    clearTimeout(timeoutHandle);
                    resolve(true);
                }
            });
            channel.postMessage({ action: 'sso', id, payload: result });
        });
    } finally {
        channel.close();
    }
};
