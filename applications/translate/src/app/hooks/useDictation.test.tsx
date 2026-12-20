import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { RequestEncryptionParams } from '@proton/lumo-api-client/core/encryptionParams';

import { whenCryptoReady } from '../lib/cryptoReady';
import { useDictation } from './useDictation';

vi.mock('../lib/cryptoReady', () => ({ whenCryptoReady: vi.fn() }));
vi.mock('@proton/lumo-api-client/core/encryptionParams', () => ({ RequestEncryptionParams: { create: vi.fn() } }));

class FakeSocket {
    static readonly OPEN = 1;

    static sockets: FakeSocket[] = [];

    readyState = 0;

    onopen: (() => void) | null = null;

    onmessage: unknown = null;

    onerror: unknown = null;

    onclose: unknown = null;

    send = vi.fn();

    close = vi.fn();

    constructor() {
        FakeSocket.sockets.push(this);
    }
}

describe('useDictation', () => {
    let state: ReturnType<typeof useDictation>;
    let unmount: () => void;
    const stopTrack = vi.fn();

    const Test = () => {
        state = useDictation({ onTranscriptUpdate: () => {}, language: 'en' });
        return null;
    };

    /** Starts dictation, and opens its socket. */
    const startAndOpen = async () => {
        await act(async () => state.toggleDictation());
        const socket = FakeSocket.sockets[0];
        socket.readyState = FakeSocket.OPEN;
        await act(async () => socket.onopen?.());
        return socket;
    };

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.stubGlobal('AudioContext', class {});
        vi.stubGlobal('WebSocket', FakeSocket);
        FakeSocket.sockets = [];
        stopTrack.mockClear();
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) },
        });
        const root = createRoot(document.createElement('div'));
        act(() => root.render(<Test />));
        unmount = () => act(() => root.unmount());
    });

    afterEach(() => {
        unmount();
        vi.unstubAllGlobals();
        vi.mocked(whenCryptoReady).mockReset();
        vi.mocked(RequestEncryptionParams.create).mockReset();
    });

    it('stops and shows an error when the crypto worker did not load', async () => {
        vi.mocked(whenCryptoReady).mockRejectedValue(new Error('worker'));
        const socket = await startAndOpen();
        expect(stopTrack).toHaveBeenCalled();
        expect(socket.close).toHaveBeenCalled();
        expect(socket.send).not.toHaveBeenCalled();
        expect(state.isDictating).toBe(false);
        expect(state.dictationError).toBe(true);
    });

    it('stops and shows an error when the keys could not be made', async () => {
        vi.mocked(whenCryptoReady).mockResolvedValue(undefined);
        vi.mocked(RequestEncryptionParams.create).mockRejectedValue(new Error('keys'));
        const socket = await startAndOpen();
        expect(stopTrack).toHaveBeenCalled();
        expect(socket.close).toHaveBeenCalled();
        expect(socket.send).not.toHaveBeenCalled();
        expect(state.isDictating).toBe(false);
        expect(state.dictationError).toBe(true);
    });

    it('sends nothing without encryption', async () => {
        vi.mocked(whenCryptoReady).mockResolvedValue(undefined);
        vi.mocked(RequestEncryptionParams.create).mockResolvedValue(undefined as never);
        const socket = await startAndOpen();
        expect(stopTrack).toHaveBeenCalled();
        expect(socket.send).not.toHaveBeenCalled();
        expect(state.dictationError).toBe(true);
    });
});
