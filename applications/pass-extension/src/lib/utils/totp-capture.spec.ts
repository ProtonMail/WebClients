import jsQR from 'jsqr';

import { default as browser } from '../../__mocks__/webextension-polyfill';
import { captureTotpFromPage } from './totp-capture';

vi.mock('jsqr');

const mockJsQR = vi.mocked(jsQR);
const captureVisibleTab = browser.tabs.captureVisibleTab;

const SCREENSHOT = 'data:image/png;base64,screenshot';

/** jsdom has no canvas backend and never loads an `Image`: stub both so the
 * decoding pipeline runs and the QR payload is whatever `jsQR` returns. */
const stubCanvas = () => {
    const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }));

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage: vi.fn(),
        getImageData,
    } as unknown as CanvasRenderingContext2D);

    return getImageData;
};

const stubImage = (fail = false) => {
    class MockImage {
        onload: (() => void) | null = null;

        onerror: (() => void) | null = null;

        naturalWidth = 100;

        naturalHeight = 100;

        set src(_: string) {
            setTimeout(() => (fail ? this.onerror?.() : this.onload?.()), 0);
        }
    }

    (global as any).Image = MockImage;
};

describe('captureTotpFromPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        captureVisibleTab.mockResolvedValue(SCREENSHOT);
        stubCanvas();
        stubImage();
    });

    afterEach(() => vi.restoreAllMocks());

    test('returns the scanned `otpauth` URI', async () => {
        const uri = 'otpauth://totp/Proton:user@proton.me?secret=JBSWY3DPEHPK3PXP&issuer=Proton';
        mockJsQR.mockReturnValue({ data: uri } as ReturnType<typeof jsQR>);

        const result = await captureTotpFromPage();

        expect(captureVisibleTab).toHaveBeenCalledWith(undefined, { format: 'png' });
        if (result.type !== 'totp') throw new Error(`expected a totp result, got ${result.type}`);
        expect(result.totpUri).toContain('secret=JBSWY3DPEHPK3PXP');
        expect(result.totpUri.startsWith('otpauth://totp/')).toBe(true);
    });

    test('reports `no-qr` when the page holds no QR code', async () => {
        mockJsQR.mockReturnValue(null);
        expect(await captureTotpFromPage()).toEqual({ type: 'no-qr' });
    });

    /** A page can hold an unrelated QR code (a wifi code, a payment link):
     * without this guard it would be stored as if it were a shared secret. */
    test('reports `not-totp` for a QR code that is not an `otpauth` URI', async () => {
        mockJsQR.mockReturnValue({ data: 'https://proton.me' } as ReturnType<typeof jsQR>);
        expect(await captureTotpFromPage()).toEqual({ type: 'not-totp' });
    });

    test.each([
        ['no secret', 'otpauth://totp/Proton'],
        ['an invalid secret', 'otpauth://totp/Proton?secret=not-base32!'],
    ])('reports `not-totp` for an `otpauth` URI with %s', async (_, uri) => {
        mockJsQR.mockReturnValue({ data: uri } as ReturnType<typeof jsQR>);
        expect(await captureTotpFromPage()).toEqual({ type: 'not-totp' });
    });

    /** `parseOTPValue` lets hotp through: with a counter it round-trips as an
     * hotp URI, and without one the fallback rebuilds it as a totp URI. Either
     * way a counter-based code would be stored as a time-based secret. */
    test.each([
        ['with a counter', 'otpauth://hotp/Acme:me?secret=JBSWY3DPEHPK3PXP&counter=5'],
        ['without a counter', 'otpauth://hotp/Acme:me?secret=JBSWY3DPEHPK3PXP'],
    ])('reports `not-totp` for an hotp URI %s', async (_, uri) => {
        mockJsQR.mockReturnValue({ data: uri } as ReturnType<typeof jsQR>);
        expect(await captureTotpFromPage()).toEqual({ type: 'not-totp' });
    });

    test('reports `no-qr` when the screenshot cannot be decoded', async () => {
        stubImage(true);
        mockJsQR.mockReturnValue({ data: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' } as ReturnType<typeof jsQR>);
        expect(await captureTotpFromPage()).toEqual({ type: 'no-qr' });
    });

    test('throws when the tab cannot be captured', async () => {
        captureVisibleTab.mockRejectedValue(new Error('No activeTab permission'));
        await expect(captureTotpFromPage()).rejects.toThrow();
    });

    test('throws when the capture comes back empty', async () => {
        captureVisibleTab.mockResolvedValue('');
        await expect(captureTotpFromPage()).rejects.toThrow();
    });
});
