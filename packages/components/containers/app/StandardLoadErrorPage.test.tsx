import { render } from '@testing-library/react';

import { reloadWindow } from '@proton/shared/lib/helpers/location';

import StandardLoadErrorPage from './StandardLoadErrorPage';

vi.mock('../../hooks/useDocumentTitle');
const desktop = vi.hoisted(() => ({ isElectronMail: true }));
vi.mock('@proton/shared/lib/helpers/desktop', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    get isElectronMail() {
        return desktop.isElectronMail;
    },
}));
vi.mock('@proton/shared/lib/helpers/location', () => ({ reloadWindow: vi.fn() }));

describe('StandardLoadErrorPage', () => {
    const reload = vi.mocked(reloadWindow);
    const fetchMock = vi.fn();

    const hangUntilAborted = (_url: string, { signal }: { signal: AbortSignal }) => {
        return new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
        });
    };

    const setOnline = (value: boolean) => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
        window.dispatchEvent(new Event(value ? 'online' : 'offline'));
    };

    const renderPage = ({ online }: { online: boolean }) => {
        setOnline(online);
        return render(<StandardLoadErrorPage />);
    };

    beforeEach(() => {
        desktop.isElectronMail = true;
        vi.useFakeTimers();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
        reload.mockReset();
        fetchMock.mockReset();
    });

    it('reloads once the server responds', async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 503 });
        renderPage({ online: false });

        setOnline(true);
        await vi.advanceTimersByTimeAsync(0);

        expect(fetchMock).toHaveBeenCalledWith(window.location.href, expect.objectContaining({ method: 'HEAD' }));
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('reloads at once outside the Inbox desktop app', () => {
        desktop.isElectronMail = false;
        renderPage({ online: false });

        setOnline(true);

        expect(reload).toHaveBeenCalledTimes(1);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('keeps the page until the server is reachable', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ ok: true });
        renderPage({ online: false });

        setOnline(true);
        await vi.advanceTimersByTimeAsync(1_999);
        expect(reload).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('cancels a request that hangs, then retries', async () => {
        fetchMock.mockImplementationOnce(hangUntilAborted).mockResolvedValue({ ok: true });
        renderPage({ online: false });

        setOnline(true);
        await vi.advanceTimersByTimeAsync(9_999);
        const { signal } = fetchMock.mock.calls[0][1];
        expect(signal.aborted).toBe(false);

        await vi.advanceTimersByTimeAsync(1);
        expect(signal.aborted).toBe(true);

        await vi.advanceTimersByTimeAsync(1_999);
        expect(reload).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('checks again at once on a new online event and reloads only once', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ ok: true });
        renderPage({ online: false });

        setOnline(true);
        await vi.advanceTimersByTimeAsync(500);
        setOnline(false);
        setOnline(true);
        await vi.advanceTimersByTimeAsync(0);
        expect(reload).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(60_000);
        expect(reload).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does nothing when the page opened while online', async () => {
        renderPage({ online: true });

        setOnline(true);
        await vi.advanceTimersByTimeAsync(0);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(reload).not.toHaveBeenCalled();
    });

    it('cancels a pending request on unmount', async () => {
        fetchMock.mockImplementation(hangUntilAborted);
        const { unmount } = renderPage({ online: false });
        setOnline(true);

        unmount();
        await vi.advanceTimersByTimeAsync(60_000);

        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(reload).not.toHaveBeenCalled();
    });

    it('stops checking after unmount', async () => {
        fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
        const { unmount } = renderPage({ online: false });
        setOnline(true);
        await vi.advanceTimersByTimeAsync(0);

        unmount();
        await vi.advanceTimersByTimeAsync(60_000);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(reload).not.toHaveBeenCalled();
    });
});
