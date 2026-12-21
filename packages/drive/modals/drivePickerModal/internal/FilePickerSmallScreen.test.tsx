import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { FilePickerModal } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { FilePickerModalHost, createDrive } from './FilePickerModal.setup';
import type { FilePickerModalOptions } from './types';

// The picker is full screen below the `small` breakpoint, which comes from the page's CSS: happy-dom loads none.
vi.mock('@proton/components/hooks/useActiveBreakpoint', async () => {
    const { mockDefaultBreakpoints } = await import('@proton/components/testing/mockUseActiveBreakpoint');
    return {
        default: () => ({
            ...mockDefaultBreakpoints,
            viewportWidth: { ...mockDefaultBreakpoints.viewportWidth, '<=small': true, small: true },
        }),
    };
});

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

describe('FilePickerModal on a small screen', () => {
    beforeAll(() => {
        // happy-dom has no layout: the virtual list needs a viewport to render its rows.
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 400 });
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 400 });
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
    });

    it('picks a file and takes it off again, then adds it', async () => {
        const onPick = vi.fn();
        await open(files('report', 'notes'), { onPick });
        await picker.verifyAddEnabled(false);

        await picker.pickFile('report.pdf');
        await picker.verifySelectedCount(1);
        await driver.expect.checked(picker.checkbox('report.pdf'), true);

        await picker.pickFile('report.pdf');
        await picker.verifyAddEnabled(false);

        await picker.pickFile('notes.pdf');
        await picker.verifyAddEnabled(true);
        await picker.addButton.click();

        expect(onPick).toHaveBeenCalledTimes(1);
        expect(onPick.mock.calls[0][0]).toEqual([expect.objectContaining({ uid: 'volume~notes', name: 'notes.pdf' })]);
    });

    it('opens a folder, and never picks it', async () => {
        await open({ documents: { name: 'Documents', children: { inside: pdf('inside.pdf') } }, ...files('report') });

        await picker.openFolder('Documents');

        await driver.expect.visible(picker.row('inside.pdf'));
        await driver.expect.visible(picker.modal.getByText('Documents · 1 item'));
        await driver.expect.count(picker.selectionToggle, 0);
    });

    it('shows a file that accept leaves out as not supported, and a tap on it does nothing', async () => {
        await open({ ...files('report'), photo: { name: 'photo.png', mime: 'image/png' } }, { accept: ['image/*'] });

        await picker.verifyNotSupported('report.pdf');
        await driver.expect.count(picker.checkbox('report.pdf'), 0);

        await picker.pickFile('report.pdf');
        await picker.verifyAddEnabled(false);
    });

    it('turns the other files off once the limit is reached, and turns them on when one is taken off', async () => {
        await open(files('a', 'b', 'c'), { maxItems: 2 });
        await driver.expect.visible(picker.limitLabel);
        await driver.expect.text(picker.limitLabel, 'Select up to 2 files');

        await picker.pickFile('a.pdf');
        await picker.pickFile('b.pdf');

        await driver.expect.enabled(picker.checkbox('c.pdf'), false);
        await driver.expect.text(picker.limitLabel, 'Up to 2');

        await picker.pickFile('a.pdf');

        await driver.expect.enabled(picker.checkbox('c.pdf'), true);
    });

    it('is a single choice when only one file can be picked', async () => {
        await open(files('a', 'b'), { multiple: false });

        await picker.pickFile('a.pdf');
        await driver.expect.attribute(picker.row('a.pdf').getByRole('radio'), 'aria-checked', 'true');

        await picker.pickFile('b.pdf');

        await driver.expect.attribute(picker.row('a.pdf').getByRole('radio'), 'aria-checked', 'false');
        await driver.expect.attribute(picker.row('b.pdf').getByRole('radio'), 'aria-checked', 'true');
    });

    it('sorts from the sort menu, and the menu shows the sort in use', async () => {
        await open({
            small: { name: 'small.txt', content: { type: 'size', size: '1KB' } },
            big: { name: 'big.txt', content: { type: 'size', size: '9KB' } },
        });
        await driver.expect.attribute(picker.sortButton, 'aria-label', 'Sort by Name');

        await picker.sortBy('Size');

        await driver.expect.attribute(picker.sortButton, 'aria-label', 'Sort by Size');
        expect((await picker.rowTexts()).map((text) => text.slice(0, 7))).toEqual(['small.t', 'big.txt']);
    });

    it('switches location from the title menu', async () => {
        const { drive } = createDrive({ ...files('report'), shared: pdf('shared.pdf') });
        drive.iterateSharedWithMeNodeUids = async function* () {
            yield 'volume~shared';
        };
        // Shared with me lists only nodes with a membership.
        const { iterateNodes } = drive;
        drive.iterateNodes = async function* (uids) {
            for await (const node of iterateNodes.call(drive, uids)) {
                yield { ...node, membership: { role: 'viewer', inviteTime: new Date() } } as typeof node;
            }
        };
        renderWithDrive(<FilePickerModalHost drive={drive} />, { drive });
        await driver.root.getByText('Open').click();
        await picker.waitForOpened();
        await driver.expect.visible(picker.row('report.pdf'));

        await picker.chooseLocation('Shared with me');

        await driver.expect.visible(picker.row('shared.pdf'));
        await driver.expect.count(picker.row('report.pdf'), 0);
        await driver.expect.text(picker.locationButton, 'Shared with me');
    });

    it('lists the computers, and the title still opens the location menu from there', async () => {
        const { drive } = createDrive(files('report'), { devices: ['MacBook Pro'] });
        renderWithDrive(<FilePickerModalHost drive={drive} />, { drive });
        await driver.root.getByText('Open').click();
        await picker.waitForOpened();
        await driver.expect.visible(picker.row('report.pdf'));

        await picker.chooseLocation('Computers');

        await driver.expect.visible(picker.row('MacBook Pro'));
        await driver.expect.text(picker.locationButton, 'Computers');

        await picker.chooseLocation('My files');

        await driver.expect.visible(picker.row('report.pdf'));
        await driver.expect.count(picker.row('MacBook Pro'), 0);
    });

    it('lists what is picked in the bottom bar, with a button to take a file off and to clear all', async () => {
        await open(files('a', 'b'));
        await picker.pickFile('a.pdf');
        await picker.pickFile('b.pdf');

        await picker.selectionToggle.click();

        await driver.expect.visible(picker.modal.getByRole('button', { name: /Remove/ }).first());
        await picker.clearAllButton.click();
        await picker.verifyAddEnabled(false);
        await driver.expect.count(picker.selectionToggle, 0);
    });

    it('counts the picks in the Add button of the footer', async () => {
        await open(files('a', 'b'));

        await picker.pickFile('a.pdf');
        await driver.expect.visible(picker.modal.getByRole('button', { name: 'Add 1 file' }));

        await picker.pickFile('b.pdf');
        await driver.expect.visible(picker.modal.getByRole('button', { name: 'Add 2 files' }));
    });
});
