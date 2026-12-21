import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { FilePickerModal } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { uploadManager } from '../../../modules/upload';
import { FilePickerModalHost, createDrive } from './FilePickerModal.setup';
import type { FilePickerModalOptions } from './types';

const driver = createHappyDomPageDriver();
const picker = new FilePickerModal(driver);

const pdf = (name: string) => ({ name, mime: 'application/pdf' });
const files = (...names: string[]) => Object.fromEntries(names.map((name) => [name, pdf(`${name}.pdf`)]));

const open = async (config: Parameters<typeof createDrive>[0], options: Partial<FilePickerModalOptions> = {}) => {
    const { drive } = createDrive(config);
    renderWithDrive(<FilePickerModalHost drive={drive} {...options} />, { drive });
    await driver.root.getByText('Open').click();
    await picker.waitForOpened();
    await driver.expect.visible(picker.row(Object.values(config)[0].name));
};

describe('FilePickerModal', () => {
    beforeAll(() => {
        // happy-dom has no layout: the virtual list needs a viewport to render its rows. The browser test covers the
        // real layout.
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 1024 });
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1024 });
    });

    beforeEach(() => {
        vi.stubGlobal(
            'IntersectionObserver',
            class {
                observe = vi.fn();
                unobserve = vi.fn();
                disconnect = vi.fn();
            }
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('opens, picks a file and hands what the user picked to onPick', async () => {
        const onPick = vi.fn();
        await open(files('report', 'notes'), { onPick });

        await picker.pickFile('report.pdf');
        await picker.verifySelectedCount(1);
        await picker.add();

        expect(onPick).toHaveBeenCalledTimes(1);
        expect(onPick.mock.calls[0][0]).toEqual([
            {
                uid: 'volume~report',
                name: 'report.pdf',
                mediaType: 'application/pdf',
                size: 1024,
                modificationTime: expect.any(Date),
                hasSignatureIssues: false,
            },
        ]);
    });

    it('shows the lock icon on a file whose signature did not verify, and tells the host', async () => {
        const onPick = vi.fn();
        const { drive } = createDrive(files('forged', 'report'));
        // The name signature of forged.pdf doesn't verify.
        const { iterateNodes } = drive;
        drive.iterateNodes = async function* (uids) {
            for await (const node of iterateNodes.call(drive, uids)) {
                // The fake never yields a missing node.
                yield 'uid' in node && node.uid === 'volume~forged'
                    ? ({
                          ...node,
                          nameAuthor: { ok: false, error: { claimedAuthor: 'x', error: 'bad' } },
                      } as typeof node)
                    : node;
            }
        };
        renderWithDrive(<FilePickerModalHost drive={drive} onPick={onPick} />, { drive });
        await driver.root.getByText('Open').click();
        await picker.waitForOpened();

        await driver.expect.visible(picker.row('forged.pdf').getByTestId('file-picker-signature-issue'));
        await driver.expect.count(picker.row('report.pdf').getByTestId('file-picker-signature-issue'), 0);

        await picker.pickFile('forged.pdf');
        await picker.add();
        expect(onPick.mock.calls[0][0]).toEqual([
            expect.objectContaining({ uid: 'volume~forged', hasSignatureIssues: true }),
        ]);
    });

    it('keeps "Add" off until a file is picked, and picks only the files accept allows', async () => {
        await open({ ...files('report'), photo: { name: 'photo.png', mime: 'image/png' } }, { accept: ['image/*'] });

        await picker.verifyAddEnabled(false);
        await picker.verifyNotSupported('report.pdf');
        await driver.expect.count(picker.checkbox('report.pdf'), 0);

        await picker.pickFile('report.pdf');
        await picker.verifyAddEnabled(false);

        await picker.pickFile('photo.png');
        await picker.verifyAddEnabled(true);
    });

    it('lists Proton Docs and Sheets as not supported, even when every file is accepted', async () => {
        const onPick = vi.fn();
        await open(
            {
                doc: { name: 'Meeting notes', mime: 'application/vnd.proton.doc' },
                sheet: { name: 'Budget', mime: 'application/vnd.proton.sheet' },
                ...files('report'),
            },
            { onPick, accept: ['*/*'] }
        );

        await picker.verifyNotSupported('Meeting notes');
        await picker.verifyNotSupported('Budget');
        await driver.expect.count(picker.checkbox('Meeting notes'), 0);

        await picker.pickFile('Meeting notes');
        await picker.verifyAddEnabled(false);
    });

    describe('browsing', () => {
        const withFolder = {
            documents: { name: 'Documents', children: { inside: pdf('inside.pdf') } },
            ...files('report'),
        };

        it('opens a folder with a click, never picks it, and picks a file alone with a double click', async () => {
            await open(withFolder);

            await picker.openFolder('Documents');

            await driver.expect.visible(picker.row('inside.pdf'));
            await driver.expect.visible(picker.modal.getByRole('navigation', { name: 'Breadcrumb' }));
            await driver.expect.count(picker.selectionToggle, 0);

            await picker.doubleClickRow('inside.pdf');
            await picker.verifySelectedCount(1);
        });

        it('opens a folder with its chevron', async () => {
            await open(withFolder);

            await picker.openFolderButton('Documents').click();
            await driver.expect.visible(picker.row('inside.pdf'));
        });

        it('sorts by the column that is clicked, and again to reverse it', async () => {
            await open({
                small: { name: 'small.txt', content: { type: 'size', size: '1KB' } },
                big: { name: 'big.txt', content: { type: 'size', size: '9KB' } },
            });

            await picker.sortBy('Size');
            expect((await picker.rowTexts()).map((text) => text.slice(0, 7))).toEqual(['small.t', 'big.txt']);

            await picker.sortBy('Size');
            expect((await picker.rowTexts()).map((text) => text.slice(0, 7))).toEqual(['big.txt', 'small.t']);
        });

        it('lists the computers from their tab, and goes back to My files', async () => {
            const { drive } = createDrive(files('report'), { devices: ['MacBook Pro'] });
            renderWithDrive(<FilePickerModalHost drive={drive} />, { drive });
            await driver.root.getByText('Open').click();
            await picker.waitForOpened();
            await driver.expect.visible(picker.row('report.pdf'));

            await picker.chooseLocation('Computers');

            await driver.expect.visible(picker.row('MacBook Pro'));
            await driver.expect.count(picker.row('report.pdf'), 0);

            await picker.chooseLocation('My files');

            await driver.expect.visible(picker.row('report.pdf'));
        });

        it('shows an empty folder', async () => {
            await open({ empty: { name: 'Empty', children: {} } });

            await picker.openFolder('Empty');

            await driver.expect.visible(picker.modal.getByText('This folder is empty'));
        });

        it('shows an error when a folder cannot load, and loads it again on retry', async () => {
            const { drive } = createDrive(withFolder);
            const iterate = drive.iterateFolderChildrenNodeUids.bind(drive);
            let fails = true;
            drive.iterateFolderChildrenNodeUids = (...args: Parameters<typeof iterate>) => {
                if (fails && args[0] === 'volume~documents') {
                    return (async function* () {
                        throw new Error('offline');
                    })();
                }
                return iterate(...args);
            };
            renderWithDrive(<FilePickerModalHost drive={drive} />, { drive });
            await driver.root.getByText('Open').click();
            await picker.waitForOpened();
            await driver.expect.visible(picker.row('report.pdf'));
            await picker.openFolder('Documents');

            await driver.expect.visible(picker.modal.getByText("Couldn't load this folder."));
            fails = false;
            await picker.modal.getByRole('button', { name: 'Try again' }).click();

            await driver.expect.visible(picker.row('inside.pdf'));
        });

        it('shows a loader until the first items load', async () => {
            const { drive } = createDrive(files('report'));
            const iterate = drive.iterateFolderChildrenNodeUids.bind(drive);
            let release = () => {};
            const held = new Promise<void>((resolve) => {
                release = resolve;
            });
            drive.iterateFolderChildrenNodeUids = (...args: Parameters<typeof iterate>) =>
                (async function* () {
                    await held;
                    yield* iterate(...args);
                })();
            renderWithDrive(<FilePickerModalHost drive={drive} />, { drive });
            await driver.root.getByText('Open').click();
            // Not waitForOpened: it waits for the loaders to go.
            await driver.expect.visible(picker.modal);

            await driver.expect.visible(picker.loading);
            await driver.expect.count(picker.row('report.pdf'), 0);

            release();

            await driver.expect.visible(picker.row('report.pdf'));
            await driver.expect.attached(picker.loading, false);
        });

        it('has no checkbox column when only one file can be picked', async () => {
            await open(files('report'), { multiple: false });

            await driver.expect.count(picker.headerCheckbox, 0);
            await driver.expect.count(picker.checkbox('report.pdf'), 0);
            await picker.pickFile('report.pdf');
            await picker.verifySelectedCount(1);
        });
    });

    describe('at maxItems', () => {
        const fiveFiles = files('a', 'b', 'c', 'd', 'e');

        it('leaves the header checkbox unchecked while files of the folder are not picked', async () => {
            await open(fiveFiles, { maxItems: 2 });

            await driver.actions.setChecked(picker.checkbox('a.pdf'), true);
            await driver.actions.setChecked(picker.checkbox('b.pdf'), true);
            await picker.verifySelectedCount(2);

            // 3 of the 5 files are not picked: the header must not look like it selects them all.
            await driver.expect.checked(picker.headerCheckbox, false);
        });

        it('hides the checkbox of the other files, but a click still picks one in place of the picks', async () => {
            await open(fiveFiles, { maxItems: 2 });
            await driver.actions.setChecked(picker.checkbox('a.pdf'), true);
            await driver.actions.setChecked(picker.checkbox('b.pdf'), true);
            await driver.expect.count(picker.checkbox('c.pdf'), 0);

            await picker.pickFile('c.pdf');

            await picker.verifySelectedCount(1);
            await driver.expect.checked(picker.checkbox('c.pdf'), true);
            await driver.expect.checked(picker.checkbox('a.pdf'), false);
        });
    });

    // The modal's exit animation never ends in happy-dom, so closing is checked in the browser test.
    describe('while a file is being uploaded', () => {
        it('asks before closing even when the upload is still starting, and keeps uploading if the user says so', async () => {
            // The upload module needs the real backend: its upload() is held, like a call still starting its files.
            const upload = vi.spyOn(uploadManager, 'upload').mockImplementation(() => new Promise<void>(() => {}));
            const cancel = vi.spyOn(uploadManager, 'cancel').mockImplementation(() => {});
            await open(files('report'));
            await picker.chooseFilesToUpload({ name: 'new.txt', content: 'x' });
            await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1));

            await picker.cancelButton.click();

            await driver.expect.visible(driver.root.getByText('Stop uploading?'));
            await driver.root.getByRole('button', { name: 'Keep uploading' }).click();
            expect(cancel).not.toHaveBeenCalled();
        });
    });
});
