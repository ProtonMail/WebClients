import broadcast from '../../lib/broadcast/broadcast';

describe('broadcast', () => {
    afterEach(() => {
        delete (window as any).chrome;
        vi.restoreAllMocks();
    });

    it('should post the message object to WebView2 in an embedded Edge browser', () => {
        const postMessage = vi.fn();
        (window as any).chrome = { webview: { postMessage } };
        const message = { type: 'HUMAN_VERIFICATION_SUCCESS', payload: { token: 'token', type: 'ownership-email' } };

        broadcast(message);

        expect(postMessage).toHaveBeenCalledWith(message);
    });

    it('should post the serialized message to the parent frame in a browser', () => {
        const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});

        broadcast({ type: 'LOADED' });

        expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: 'LOADED' }), '*');
    });
});
