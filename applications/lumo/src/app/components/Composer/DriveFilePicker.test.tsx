import { type ReactNode, createRef } from 'react';

import { act, render } from '@testing-library/react';

import type { PickedFile } from '@proton/drive/public/drivePickerModal';

import { MAX_ASSET_SIZE, MAX_PROVISIONAL_ATTACHMENTS } from '../../constants';
import { DriveFileTooLargeError } from '../../hooks/useDriveSDK';
import { DriveFilePicker, type DriveFilePickerHandle } from './DriveFilePicker';

const createNotification = vi.fn();
const downloadFile = vi.fn();
const handleLocalFileProcessing = vi.fn();
const showDrivePickerModal = vi.fn();
const captureMessage = vi.fn();
const hideComposer = vi.fn();
let attachmentCount = 0;
const drive = {};
let isDriveStarted = true;
let pickerElement: ReactNode = null;
let isGuest = false;
let isFlagOn = true;

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/drive/public/drivePickerModal', () => ({
    useDrivePickerModal: () => ({ drivePickerModal: pickerElement, showDrivePickerModal }),
}));
vi.mock('@proton/drive/sdk', () => ({ getDrive: () => (isDriveStarted ? drive : undefined) }));
vi.mock('@proton/shared/lib/helpers/sentry', () => ({
    captureMessage: (...args: unknown[]) => captureMessage(...args),
}));
vi.mock('../../hooks/useDriveSDK', async () => ({
    ...(await vi.importActual<object>('../../hooks/useDriveSDK')),
    useDriveSDK: () => ({ downloadFile }),
}));
vi.mock('../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({ driveFilePicker: isFlagOn }) }));
vi.mock('../../providers/IsGuestProvider', () => ({ useIsGuest: () => isGuest }));
vi.mock('../../redux/hooks', () => ({ useLumoStore: () => ({ getState: () => ({}) }) }));
vi.mock('../../redux/selectors', () => ({
    selectProvisionalAttachments: () => ({ length: attachmentCount }),
}));
vi.mock('./ExcelSheetSelectionModal', () => ({
    useExcelSheetSelection: () => ({ requestSheetSelection: vi.fn(), modal: null }),
}));
vi.mock('./hooks/useNativeComposerVisibilityApi', () => ({
    useNativeComposerVisibilityApi: (config: unknown) => hideComposer(config),
}));
vi.mock('./hooks/useFileHandling', () => ({ useFileHandling: () => ({ handleLocalFileProcessing }) }));

const pickedFile = (name: string, size = 10, mediaType = 'text/plain'): PickedFile =>
    ({ uid: name, name, size, mediaType, modificationTime: new Date(0) }) as PickedFile;

const renderPicker = () => {
    const ref = createRef<DriveFilePickerHandle>();
    render(<DriveFilePicker ref={ref} messageChain={[]} />);
    return ref;
};

/** Opens the picker and returns the `onPick` Lumo passed to it. */
const open = () => {
    const ref = renderPicker();
    act(() => ref.current!.open());
    const onPick = showDrivePickerModal.mock.calls[0][0].onPick as (
        files: PickedFile[],
        options: { signal: AbortSignal }
    ) => Promise<void>;
    // The picker passes a signal it aborts when the user closes it.
    return (files: PickedFile[], controller = new AbortController()) => onPick(files, { signal: controller.signal });
};

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
// Attaching starts in a timer, after the picker closed. That timer is set a few microtasks after the code under test
// returns, so after the first timer of `flush`: on a slow machine (CI), a millisecond can pass in between and Node then
// runs the first `flush` timer alone. The second one is set after the attach timer, so it always runs after it.
const flush = () =>
    act(async () => {
        await nextTask();
        await nextTask();
    });
const processedNames = () => handleLocalFileProcessing.mock.calls.map(([file]) => file.name);

describe('DriveFilePicker', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        attachmentCount = 0;
        isDriveStarted = true;
        pickerElement = null;
        isGuest = false;
        isFlagOn = true;
        handleLocalFileProcessing.mockResolvedValue(undefined);
    });

    it('renders nothing for guests, so the caller keeps the previous "Add from Drive"', () => {
        isGuest = true;
        expect(renderPicker().current).toBeNull();
    });

    it('renders nothing when the flag is off', () => {
        isFlagOn = false;
        expect(renderPicker().current).toBeNull();
    });

    it('lets the user pick only as many files as the composer has room for', () => {
        attachmentCount = MAX_PROVISIONAL_ATTACHMENTS - 2;
        open();
        expect(showDrivePickerModal.mock.calls[0][0].drive).toBe(drive);
        expect(showDrivePickerModal).toHaveBeenCalledWith(expect.objectContaining({ mode: 'file', maxItems: 2 }));
    });

    it('keeps the picker open until the downloads end, then processes the files in the picked order', async () => {
        const resolvers: Record<string, (data: ArrayBuffer) => void> = {};
        downloadFile.mockImplementation(
            (uid: string) => new Promise<ArrayBuffer>((resolve) => (resolvers[uid] = resolve))
        );
        const onPick = open();

        let picked = false;
        void onPick([pickedFile('a.txt'), pickedFile('b.txt'), pickedFile('c.txt')]).then(() => (picked = true));
        await flush();
        expect(Object.keys(resolvers)).toEqual(['a.txt', 'b.txt', 'c.txt']);
        expect(downloadFile).toHaveBeenCalledWith('a.txt', undefined, {
            maxBytes: MAX_ASSET_SIZE,
            signal: expect.any(AbortSignal),
        });

        resolvers['c.txt'](new ArrayBuffer(1));
        resolvers['b.txt'](new ArrayBuffer(1));
        await flush();
        expect(picked).toBe(false);
        expect(handleLocalFileProcessing).not.toHaveBeenCalled();

        resolvers['a.txt'](new ArrayBuffer(1));
        await flush();
        expect(picked).toBe(true);
        expect(processedNames()).toEqual(['a.txt', 'b.txt', 'c.txt']);
    });

    it('skips unsupported files and files that say they are too large, without downloading them', async () => {
        downloadFile.mockResolvedValue(new ArrayBuffer(1));
        const onPick = open();

        await act(() =>
            onPick([
                pickedFile('archive.zip', 10, 'application/zip'),
                pickedFile('big.txt', MAX_ASSET_SIZE + 1),
                pickedFile('ok.txt'),
            ])
        );
        await flush();

        expect(downloadFile.mock.calls.map(([uid]) => uid)).toEqual(['ok.txt']);
        expect(processedNames()).toEqual(['ok.txt']);
        expect(createNotification).toHaveBeenCalledTimes(2);
    });

    it('says a file is too large when its download goes over the limit, whatever size it claimed', async () => {
        downloadFile.mockRejectedValueOnce(new DriveFileTooLargeError()).mockResolvedValue(new ArrayBuffer(1));
        const onPick = open();

        await act(() => onPick([pickedFile('lies.txt', 10), pickedFile('ok.txt')]));
        await flush();

        expect(processedNames()).toEqual(['ok.txt']);
        expect(createNotification).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'error', text: expect.stringContaining('too large') })
        );
        expect(captureMessage).not.toHaveBeenCalled();
    });

    it('reports a failed download without the file name, and still attaches the others', async () => {
        downloadFile
            .mockRejectedValueOnce(new TypeError('Could not read "secret.txt"'))
            .mockResolvedValue(new ArrayBuffer(1));
        const onPick = open();

        await act(() => onPick([pickedFile('secret.txt'), pickedFile('b.txt')]));
        await flush();

        expect(processedNames()).toEqual(['b.txt']);
        expect(captureMessage).toHaveBeenCalledWith('Lumo: downloading a file picked in Drive failed', {
            level: 'error',
            extra: { errorName: 'TypeError' },
        });
        expect(JSON.stringify(captureMessage.mock.calls)).not.toContain('secret');
    });

    it('stops attaching when the composer filled up meanwhile: the rest is left to the limit check of the processing', async () => {
        attachmentCount = MAX_PROVISIONAL_ATTACHMENTS - 5;
        downloadFile.mockResolvedValue(new ArrayBuffer(1));
        const attached: string[] = [];
        // Like the real one: it returns early when the composer is full. Processing the first file fills it, as an
        // Excel file split into sheets can.
        handleLocalFileProcessing.mockImplementation(async (file: File) => {
            if (attachmentCount >= MAX_PROVISIONAL_ATTACHMENTS) {
                return;
            }
            attached.push(file.name);
            attachmentCount = MAX_PROVISIONAL_ATTACHMENTS;
        });
        const onPick = open();

        await act(() => onPick([pickedFile('a.txt'), pickedFile('b.txt'), pickedFile('c.txt')]));
        await flush();

        expect(attached).toEqual(['a.txt']);
    });

    it('does not attach before the picker had the time to close', async () => {
        // Fake timers: with real ones, the attach timer can fire before the assertion on a slow machine.
        vi.useFakeTimers({ toFake: ['setTimeout'] });
        try {
            downloadFile.mockResolvedValue(new ArrayBuffer(1));
            const onPick = open();

            await onPick([pickedFile('a.txt')]);

            expect(handleLocalFileProcessing).not.toHaveBeenCalled();
            await act(() => vi.runAllTimersAsync());
            expect(processedNames()).toEqual(['a.txt']);
        } finally {
            vi.useRealTimers();
        }
    });

    describe('when the user closes the picker while files download', () => {
        it('gives the signal to every download, and stops the queue and the attachments, silently', async () => {
            const resolvers: Record<string, (data: ArrayBuffer) => void> = {};
            downloadFile.mockImplementation(
                (uid: string, _progress: unknown, { signal }: { signal: AbortSignal }) =>
                    new Promise<ArrayBuffer>((resolve, reject) => {
                        resolvers[uid] = resolve;
                        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
                    })
            );
            const controller = new AbortController();
            const onPick = open();

            const picking = onPick(
                ['a', 'b', 'c', 'd', 'e'].map((name) => pickedFile(`${name}.txt`)),
                controller
            );
            await flush();
            // Three at a time.
            expect(downloadFile).toHaveBeenCalledTimes(3);
            resolvers['a.txt'](new ArrayBuffer(1));
            await flush();

            controller.abort();
            await act(() => picking);
            await flush();

            // `d.txt` started before the abort; `e.txt` never starts.
            expect(downloadFile.mock.calls.map(([uid]) => uid)).not.toContain('e.txt');
            expect(handleLocalFileProcessing).not.toHaveBeenCalled();
            expect(createNotification).not.toHaveBeenCalled();
            expect(captureMessage).not.toHaveBeenCalled();
        });

        it('does not attach files when the picker was closed during the downloads', async () => {
            downloadFile.mockResolvedValue(new ArrayBuffer(1));
            const controller = new AbortController();
            const onPick = open();

            const picking = onPick([pickedFile('a.txt')], controller);
            controller.abort();
            await act(() => picking);
            await flush();

            expect(handleLocalFileProcessing).not.toHaveBeenCalled();
        });
    });

    describe('when Drive is not started', () => {
        it('tells the user to try again, without opening the picker', () => {
            isDriveStarted = false;
            const ref = renderPicker();

            act(() => ref.current!.open());

            expect(showDrivePickerModal).not.toHaveBeenCalled();
            expect(createNotification).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'info', text: expect.stringContaining('still loading') })
            );
        });

        it('opens as soon as Drive is started, without the picker being rendered again', () => {
            isDriveStarted = false;
            const ref = renderPicker();
            isDriveStarted = true;

            act(() => ref.current!.open());

            expect(showDrivePickerModal).toHaveBeenCalledTimes(1);
        });
    });

    describe('native composer', () => {
        it('hides the native composer while the picker is on screen, and shows it again after', () => {
            const { rerender } = render(<DriveFilePicker messageChain={[]} />);
            expect(hideComposer).toHaveBeenLastCalledWith({ hideComposer: false });

            pickerElement = <div>picker</div>;
            rerender(<DriveFilePicker messageChain={[]} />);
            expect(hideComposer).toHaveBeenLastCalledWith({ hideComposer: true });

            pickerElement = null;
            rerender(<DriveFilePicker messageChain={[]} />);
            expect(hideComposer).toHaveBeenLastCalledWith({ hideComposer: false });
        });
    });
});
