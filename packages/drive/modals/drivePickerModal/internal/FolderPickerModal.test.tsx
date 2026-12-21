import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { FolderPickerModal } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { createDrive } from './FilePickerModal.setup';
import { SaveHost } from './FolderPickerModal.setup';

const driver = createHappyDomPageDriver();
const config = {
    docs: {
        name: 'Documents',
        children: {
            inner: { name: 'Inner', children: {} },
            moving: { name: 'Moving', children: {} },
            report: { name: 'Report.pdf', mime: 'application/pdf' },
        },
    },
    file: { name: 'Root file.txt' },
};
const onPick = vi.fn();
const savePicker = new FolderPickerModal(driver, { submit: 'Save here' });

const openSave = async () => {
    const { drive } = createDrive(config);
    // Only the client supplied at open time has Documents.
    const { drive: backgroundDrive } = createDrive({});
    renderWithDrive(<SaveHost drive={drive} onPick={onPick} />, { drive: backgroundDrive });
    await driver.root.getByText('Open').click();
    await driver.expect.visible(savePicker.row('Documents'));
    return drive;
};

describe('FolderPickerModal', () => {
    beforeAll(() => {
        // happy-dom has no layout: the virtual list needs a viewport to render its rows.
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
        onPick.mockReset();
    });

    it('saves to My files without source items and lists only folders', async () => {
        await openSave();
        await savePicker.verifyNotListed('Root file.txt');
        await savePicker.submit();
        await vi.waitFor(() =>
            expect(onPick).toHaveBeenCalledWith({ uid: 'volume~root', name: 'My files' }, expect.anything())
        );
    });

    it('returns the name and UID of a new nested save destination', async () => {
        const drive = await openSave();
        await savePicker.openPath('My files', ['Documents']);
        await savePicker.createNewFolder('Plans');
        await savePicker.verifyOpenedIn('My files', 'Plans');
        await savePicker.submit();
        await vi.waitFor(() =>
            expect(onPick).toHaveBeenCalledWith({ uid: expect.any(String), name: 'Plans' }, expect.anything())
        );
        expect(await drive.getNode(onPick.mock.calls[0][0].uid)).toMatchObject({ parentUid: 'volume~docs' });
    });

    it('uses the host destination, exclusions, labels and restriction', async () => {
        const { drive } = createDrive(config);
        const picker = new FolderPickerModal(driver, { submit: 'Select here' });
        renderWithDrive(
            <SaveHost
                drive={drive}
                onPick={onPick}
                initialFolderUid="volume~docs"
                excludedUids={['volume~docs.moving']}
                allowCreateFolder={false}
                submitLabel="Select here"
                getDisabledReason={({ uid }) => (uid === 'volume~docs' ? 'Choose a subfolder' : undefined)}
            />,
            { drive }
        );
        await driver.root.getByText('Open').click();
        await picker.verifyOpenedIn('My files', 'Documents');
        await picker.verifyNotListed('Moving');
        await picker.verifyBlockedReason('Choose a subfolder');
        await picker.verifySubmitButtonState({ enabled: false });
        await driver.expect.count(picker.newFolderButton, 0);
        await picker.openFolder('Inner');
        await picker.submit();
        await vi.waitFor(() =>
            expect(onPick).toHaveBeenCalledWith({ uid: 'volume~docs.inner', name: 'Inner' }, expect.anything())
        );
    });

    it('cannot save or create at a location list', async () => {
        await openSave();
        await savePicker.chooseLocation('Computers');
        await savePicker.verifyBlockedReason('Open a folder first');
        await savePicker.verifyCreateNewFolderDisabled();
        await savePicker.verifySubmitButtonState({ enabled: false });
    });
});
