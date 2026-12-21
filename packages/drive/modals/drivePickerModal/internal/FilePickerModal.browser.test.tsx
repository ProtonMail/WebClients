import { afterEach, describe, expect, it, vi } from 'vitest';

import { FilePickerModal } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { createVitestBrowserPageDriver } from '../../../modules/testing/vitestBrowserPageDriver';
import { uploadManager } from '../../../modules/upload';
import { FilePickerModalHost, createDrive, manyFiles } from './FilePickerModal.setup';

const driver = createVitestBrowserPageDriver();
const picker = new FilePickerModal(driver);

const FILE_COUNT = 200;
const first = 'Photo 001.png';
const last = `Photo ${FILE_COUNT}.png`;

const open = async (config = manyFiles(FILE_COUNT)) => {
    const drive = createDrive(config);
    renderWithDrive(<FilePickerModalHost drive={drive.drive} />, { drive: drive.drive });
    await driver.root.getByText('Open').click();
    await picker.waitForOpened();
    await driver.expect.visible(picker.row(first));
    return drive;
};

// Browser tests: the list is virtual and its shadow and thumbnails follow the scroll position, which needs layout
// (the design system that vitest.browser.setup.ts loads).
describe('FilePickerModal', () => {
    afterEach(async () => {
        vi.restoreAllMocks();
        // Some tests close the picker themselves.
        if (await driver.actions.isVisible(picker.modal)) {
            await picker.cancelButton.click();
            await picker.waitForClosed();
        }
    });

    it('opens a folder with a click, and a double click does not open the folder inside it', async () => {
        await open({
            outer: { name: 'Outer', children: { inner: { name: 'Inner', children: manyFiles(1) } } },
            ...manyFiles(3),
        });

        // The second click lands on "Inner", now at the same place as "Outer" was.
        await picker.doubleClickRow('Outer');

        await driver.expect.visible(picker.row('Inner'));
        await driver.expect.attached(picker.row(first), false);
    });

    it('opens a folder with a click in the empty checkbox space of its row, when several files can be picked', async () => {
        const drive = createDrive({ outer: { name: 'Outer', children: manyFiles(1) }, ...manyFiles(3) });
        renderWithDrive(<FilePickerModalHost drive={drive.drive} multiple />, { drive: drive.drive });
        await driver.root.getByText('Open').click();
        await picker.waitForOpened();

        // A real click at the cell's center: it must reach the row's click target, drawn over the empty cell.
        await driver.actions.forceClick(picker.row('Outer').getByTestId('checkbox'));

        await driver.expect.attached(picker.row('Photo 002.png'), false);
        await driver.expect.visible(picker.row(first));
    });

    it('does not pick the file that a double click on a folder lands on', async () => {
        await open({
            outer: { name: 'Outer', children: { file: { name: 'Inside.png', mime: 'image/png' } } },
            ...manyFiles(3),
        });

        // A double click slow enough for the folder to load between its clicks: the second one lands on "Inside.png",
        // now where "Outer" was. A real double click is too fast here, as the fake folder loads in one batch.
        await picker.openFolder('Outer');
        await driver.expect.visible(picker.row('Inside.png'));
        const insideRow = [...document.querySelectorAll('[data-testid="drive-explorer-row"]')].find((row) =>
            row.textContent?.includes('Inside.png')
        );
        const activator = insideRow?.querySelector('[data-testid="item-a11y-activator"]');
        for (const type of ['mousedown', 'mouseup', 'click']) {
            activator?.dispatchEvent(new MouseEvent(type, { bubbles: true, detail: 2 }));
        }

        await driver.expect.count(picker.selectionToggle, 0);
    });

    it('renders only the rows in view, and reaches the last file by scrolling', async () => {
        await open();

        expect(await picker.renderedRowCount()).toBeLessThan(FILE_COUNT);
        await driver.expect.attached(picker.row(last), false);

        await picker.scrollToBottom();

        await driver.expect.visible(picker.row(last));
        await driver.expect.attached(picker.row(first), false);
    });

    it('shows the bottom shadow while more rows are below, and hides it at the end', async () => {
        await open();

        await driver.expect.visible(picker.moreBelowShadow);

        await picker.scrollToBottom();

        await driver.expect.attached(picker.moreBelowShadow, false);
    });

    it('has no bottom shadow when every row fits', async () => {
        await open(manyFiles(3));

        await driver.expect.attached(picker.moreBelowShadow, false);
    });

    it('loads thumbnails for the rows in view, then for the rows scrolled to', async () => {
        const { requestedThumbnails } = await open();

        await expect.poll(() => requestedThumbnails.includes('volume~photo001')).toBe(true);
        expect(requestedThumbnails).not.toContain(`volume~photo${FILE_COUNT}`);

        await picker.scrollToBottom();

        await expect.poll(() => requestedThumbnails.includes(`volume~photo${FILE_COUNT}`)).toBe(true);
        expect(requestedThumbnails.length).toBeLessThan(FILE_COUNT);
    });

    it('keeps the picked files when sorting by a column', async () => {
        await open(manyFiles(3));
        await picker.pickFile(first);
        await picker.verifySelectedCount(1);

        await picker.sortBy('Size');

        await picker.verifySelectedCount(1);
    });

    it('closes on Escape in the list, whatever is picked', async () => {
        const onPick = vi.fn();
        const drive = createDrive(manyFiles(3));
        renderWithDrive(<FilePickerModalHost drive={drive.drive} onPick={onPick} />, { drive: drive.drive });
        await driver.root.getByText('Open').click();
        await picker.waitForOpened();
        await driver.expect.visible(picker.row(first));
        await picker.pickFile(first);

        await driver.actions.press(picker.row(first), 'Escape');

        await picker.waitForClosed();
        expect(onPick).not.toHaveBeenCalled();
    });

    it('asks to stop the uploads before closing, and cancels nothing if the user keeps uploading', async () => {
        // The upload module needs the real backend: its upload() is held, like a call still starting its files.
        vi.spyOn(uploadManager, 'upload').mockImplementation(() => new Promise<void>(() => {}));
        const cancel = vi.spyOn(uploadManager, 'cancel').mockImplementation(() => {});
        await open(manyFiles(3));
        await picker.chooseFilesToUpload({ name: 'new.txt', content: 'x' });

        await picker.cancelButton.click();
        const stopTitle = driver.root.getByText('Stop uploading?');
        await driver.expect.visible(stopTitle);
        await driver.root.getByRole('button', { name: 'Keep uploading' }).click();

        await driver.expect.hidden(stopTitle);
        expect(cancel).not.toHaveBeenCalled();

        // Asked again, the user stops the upload: the picker closes.
        await picker.cancelButton.click();
        await driver.root.getByRole('button', { name: 'Stop uploading', exact: true }).click();
        await picker.waitForClosed();
    });

    it('returns a large file and its metadata so the host can offer a link', async () => {
        const { drive } = createDrive({
            video: { name: 'Presentation.mp4', mime: 'video/mp4', content: { type: 'size', size: '32MB' } },
        });
        const onPick = vi.fn();
        renderWithDrive(<FilePickerModalHost drive={drive} onPick={onPick} />, { drive });
        await driver.root.getByText('Open').click();
        await driver.expect.visible(picker.row('Presentation.mp4'));
        await picker.pickFile('Presentation.mp4');
        await picker.add();
        await picker.waitForClosed();
        expect(onPick).toHaveBeenCalledWith(
            [expect.objectContaining({ uid: 'volume~video', name: 'Presentation.mp4', size: 32 * 1024 * 1024 })],
            expect.anything()
        );
    });
});
