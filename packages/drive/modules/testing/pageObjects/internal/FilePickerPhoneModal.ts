import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

/** The shared file picker (`@proton/drive/public/filePickerModal`), full screen layout below the `small` breakpoint. */
export class FilePickerPhoneModal extends BaseModal {
    readonly addButton: PageLocator;
    /** The "Cancel" of the header. */
    readonly cancelButton: PageLocator;
    /** The title of the screen, which opens the location menu. */
    readonly locationButton: PageLocator;
    readonly sortButton: PageLocator;
    /** The "N selected" or "Hide" toggle of the bottom bar. */
    readonly selectionToggle: PageLocator;
    /** The "Clear all" button of the list of picks, which empties it. */
    readonly clearAllButton: PageLocator;
    /** "Select up to N files" or "Up to N" in the bottom bar. */
    readonly limitLabel: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);
        this.addButton = this.modal.getByRole('button', { name: /^Add( \d+ files?)?$/ });
        this.cancelButton = this.modal.getByRole('button', { name: 'Cancel', exact: true });
        // From the page, not the modal: an open menu is a dialog of its own, and the last one in the page.
        this.locationButton = driver.root.getByRole('button', { name: /^(My files|Shared with me|Devices)$/ }).first();
        this.sortButton = driver.root.getByRole('button', { name: /^Sort by / });
        this.selectionToggle = this.modal.getByRole('button', { name: /^(\d+ selected|Hide)$/ });
        this.clearAllButton = this.modal.getByRole('button', { name: 'Clear all', exact: true });
        this.limitLabel = this.modal.getByText(/^(Select up to|Up to) /);
    }

    /** The text of the rows in the page, in order: the name first. */
    async rowTexts() {
        return this.driver.actions.allTextContents(this.driver.root.getByTestId('file-picker-phone-row'));
    }

    /** A file row: a checkbox (or a radio when one file can be picked), unless the file is not supported. */
    file(name: string) {
        return this.driver.root.getByTestId('file-picker-phone-row').filter({ hasText: name });
    }

    /** The button of a file that can be picked: a checkbox, or a radio when only one file can be picked. */
    fileButton(name: string) {
        const { actions } = this.driver;
        return actions.or(this.file(name).getByRole('checkbox'), this.file(name).getByRole('radio'));
    }

    /** The button of a folder row. */
    folderButton(name: string) {
        return this.file(name).getByRole('button');
    }

    /** A tap on a file row picks it, or takes it off the picks. */
    async tapFile(name: string) {
        await this.fileButton(name).click();
    }

    async tapFolder(name: string) {
        await this.folderButton(name).click();
    }

    async chooseLocation(location: 'My files' | 'Shared with me' | 'Computers') {
        await this.locationButton.click();
        // The menu is the last in the page: the title button may have the same name.
        await this.driver.root.getByRole('button', { name: location, exact: true }).last().click();
    }

    async sortBy(field: 'Name' | 'Modified' | 'Size') {
        await this.sortButton.click();
        await this.driver.root.getByRole('button', { name: field, exact: true }).last().click();
    }

    async verifyNotSupported(name: string) {
        await this.driver.expect.visible(this.file(name).getByText('Not supported'), {
            message: `"${name}" should show "Not supported"`,
        });
    }

    async verifyAddEnabled(enabled: boolean) {
        await this.driver.expect.enabled(this.addButton, enabled, {
            message: `"Add" should be ${enabled ? 'enabled' : 'disabled'}`,
        });
    }

    async verifySelectedCount(count: number) {
        await this.driver.expect.visible(this.modal.getByRole('button', { name: `${count} selected` }), {
            message: `The picker should show "${count} selected"`,
        });
    }
}
