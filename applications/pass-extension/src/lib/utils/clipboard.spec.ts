import { textareaCopy } from '@proton/pass/lib/clipboard/utils';

import { writeClipboardText } from './clipboard';
import { sendSafariMessage } from './safari';

vi.mock('./safari');
vi.mock('@proton/pass/lib/clipboard/utils');

const setBuildTarget = (value: string) => ((global as any).BUILD_TARGET = value);
const onSecurePage = () =>
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
const onHttpPage = () => vi.stubGlobal('navigator', { clipboard: undefined });
const onBlockedClipboard = () =>
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) } });

describe('writeClipboardText', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setBuildTarget('chrome');
    });

    afterEach(() => vi.unstubAllGlobals());

    test('copies with the clipboard API when the page allows it', async () => {
        onSecurePage();
        await writeClipboardText('secret');

        expect(navigator.clipboard.writeText).toHaveBeenCalledWith('secret');
        expect(textareaCopy).not.toHaveBeenCalled();
        expect(sendSafariMessage).not.toHaveBeenCalled();
    });

    test('copies through the native app on a Safari http page', async () => {
        setBuildTarget('safari');
        onHttpPage();

        await expect(writeClipboardText('secret')).resolves.toBeUndefined();
        expect(sendSafariMessage).toHaveBeenCalledWith({ writeToClipboard: { Content: 'secret' } });
    });

    test('copies with a textarea on a Chrome http page', async () => {
        setBuildTarget('chrome');
        onHttpPage();

        await expect(writeClipboardText('secret')).resolves.toBeUndefined();
        expect(textareaCopy).toHaveBeenCalledWith('secret');
    });

    test('copies through the native app when Safari blocks the clipboard API', async () => {
        setBuildTarget('safari');
        onBlockedClipboard();

        await expect(writeClipboardText('secret')).resolves.toBeUndefined();
        expect(sendSafariMessage).toHaveBeenCalledWith({ writeToClipboard: { Content: 'secret' } });
    });

    test('copies with a textarea when the host page blocks the clipboard API', async () => {
        setBuildTarget('chrome');
        onBlockedClipboard();

        await expect(writeClipboardText('secret')).resolves.toBeUndefined();
        expect(textareaCopy).toHaveBeenCalledWith('secret');
    });
});
