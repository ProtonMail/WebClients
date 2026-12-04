import {
    ExternalSSOError,
    handleExternalSSOLogin,
    sendExternalSSOResult,
} from '../../lib/authentication/ssoExternalLogin';

const result = { uid: 'uid-1', token: 'token-1' };

const openTab = () => {
    const tab = { closed: false, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    return tab;
};

describe('handleExternalSSOLogin', () => {
    let abortController: AbortController;

    beforeEach(() => {
        abortController = new AbortController();
        window.sessionStorage.clear();
    });

    afterEach(() => {
        abortController.abort();
        vi.useRealTimers();
    });

    it('gets the result over the channel when the provider tab has no opener, and closes it', async () => {
        const tab = openTab();
        const promise = handleExternalSSOLogin({ token: 'challenge', signal: abortController.signal });

        // The provider tab has a copy of this session storage
        await expect(sendExternalSSOResult(result)).resolves.toBe(true);
        await expect(promise).resolves.toEqual(result);
        expect(tab.close).toHaveBeenCalled();
    });

    it('ignores a result sent for another tab', async () => {
        openTab();
        const promise = handleExternalSSOLogin({ token: 'challenge', signal: abortController.signal });
        window.sessionStorage.setItem('sso-channel-id', 'another-tab');

        await expect(sendExternalSSOResult(result, 200)).resolves.toBe(false);
        abortController.abort();
        await expect(promise).rejects.toBeInstanceOf(ExternalSSOError);
    });

    it('still gets the result over window.opener', async () => {
        // MessageEvent only takes a real window as its source
        const iframe = document.body.appendChild(document.createElement('iframe'));
        const tab = iframe.contentWindow!;
        vi.spyOn(window, 'open').mockReturnValue(tab);
        const promise = handleExternalSSOLogin({ token: 'challenge', signal: abortController.signal });

        window.dispatchEvent(
            new MessageEvent('message', {
                data: { action: 'sso', payload: result },
                origin: window.location.origin,
                source: tab,
            })
        );
        await expect(promise).resolves.toEqual(result);
        iframe.remove();
    });

    it('opens the provider tab without a channel where BroadcastChannel is missing', async () => {
        vi.stubGlobal('BroadcastChannel', undefined);
        openTab();
        const promise = handleExternalSSOLogin({ token: 'challenge', signal: abortController.signal });

        expect(window.sessionStorage.getItem('sso-channel-id')).toBeNull();
        abortController.abort();
        await expect(promise).rejects.toBeInstanceOf(ExternalSSOError);
        vi.unstubAllGlobals();
    });

    it('keeps waiting for a cut-off provider tab after the user comes back here, and still gets the result', async () => {
        vi.useFakeTimers();
        const tab = openTab();
        const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
        const promise = handleExternalSSOLogin({ token: 'challenge', signal: abortController.signal });
        const settled = vi.fn();
        promise.then(settled, settled);

        // Cut off while the user is in it
        tab.closed = true;
        await vi.advanceTimersByTimeAsync(2500);

        hasFocus.mockReturnValue(true);
        window.dispatchEvent(new FocusEvent('focus'));
        await vi.advanceTimersByTimeAsync(5000);
        expect(settled).not.toHaveBeenCalled();

        await expect(sendExternalSSOResult(result)).resolves.toBe(true);
        await expect(promise).resolves.toEqual(result);
    });

    it('fails as soon as this tab gets the focus back from a closed provider tab', async () => {
        vi.useFakeTimers();
        const tab = openTab();
        const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
        const promise = handleExternalSSOLogin({ token: 'challenge', signal: abortController.signal });

        tab.closed = true;
        hasFocus.mockReturnValue(true);
        window.dispatchEvent(new FocusEvent('focus'));
        await expect(promise).rejects.toThrow('Process closed');
    });
});

describe('sendExternalSSOResult', () => {
    beforeEach(() => {
        window.sessionStorage.clear();
    });

    it('does nothing when this tab was not opened for an SSO sign-in', async () => {
        await expect(sendExternalSSOResult(result)).resolves.toBe(false);
    });

    it('gives up when nobody answers, and forgets the id', async () => {
        window.sessionStorage.setItem('sso-channel-id', 'gone');

        await expect(sendExternalSSOResult(result, 100)).resolves.toBe(false);
        expect(window.sessionStorage.getItem('sso-channel-id')).toBeNull();
    });
});
