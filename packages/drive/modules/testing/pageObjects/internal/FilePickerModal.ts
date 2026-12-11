import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

/** The shared file picker (`@proton/drive/public/filePickerModal`), desktop layout. */
export class FilePickerModal extends BaseModal {
    /** The scrolling list of the open folder. Only the rows in view are in the page. */
    readonly list: PageLocator;
    /** The shadow at the bottom edge of the list while more rows are below. */
    readonly moreBelowShadow: PageLocator;

    /** The "Add" button of the footer: "Add", "Add 1 file", "Add 2 files". */
    readonly addButton: PageLocator;
    readonly cancelButton: PageLocator;
    /** The hidden file input behind the Upload button. */
    readonly uploadInput: PageLocator;
    /** The loader the list shows until the first items of a folder load. */
    readonly loading: PageLocator;
    /** The checkbox of the list header, which selects every file of the folder. */
    readonly headerCheckbox: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);
        this.addButton = this.modal.getByRole('button', { name: /^Add( \d+ files?)?$/ });
        this.cancelButton = this.modal.getByRole('button', { name: 'Cancel', exact: true });
        this.uploadInput = this.modal.getByTestId('file-picker-upload-input');
        this.loading = this.modal.getByRole('status');
        this.headerCheckbox = this.modal.getByTestId('checkbox-select-all');
        this.list = this.modal.getByTestId('drive-explorer-scroll');
        this.moreBelowShadow = this.modal.getByTestId('file-picker-more-below');
    }

    /** The row of a file or folder, by its name. Names in the tests must not contain each other. */
    row(name: string) {
        return this.list.getByRole('row').filter({ hasText: name });
    }

    /** The checkbox of a row. A file that can't be picked, or that the limit leaves out, has none. */
    checkbox(name: string) {
        return this.row(name).getByRole('checkbox');
    }

    /** Chooses files in the file dialog of the Upload button. */
    async chooseFilesToUpload(...files: { name: string; content: string }[]) {
        await this.driver.actions.uploadFiles(this.uploadInput, files);
    }

    async add() {
        await this.addButton.click();
    }

    /** The invisible button over a row, which gets its clicks and key presses. */
    private activator(name: string) {
        return this.row(name).getByTestId('item-a11y-activator');
    }

    async pickFile(name: string) {
        await this.activator(name).click();
    }

    async openFolder(name: string) {
        await this.driver.actions.doubleClick(this.activator(name));
    }

    async sortBy(column: 'Name' | 'Modified' | 'Size') {
        await this.modal.getByRole('columnheader', { name: column }).getByText(column, { exact: true }).click();
    }

    async scrollToBottom() {
        await this.driver.actions.evaluateAll(
            this.list,
            async (nodes) => {
                for (const node of nodes) {
                    node.scrollTo(0, node.scrollHeight);
                }
                // Lets the scroll handlers, the observers and the virtual list run.
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            },
            undefined
        );
    }

    /** How many file and folder rows are in the page now. */
    async renderedRowCount() {
        return this.driver.actions.count(this.list.getByTestId('drive-explorer-row'));
    }

    /** The text of the rows in the page, in order: the name first. */
    async rowTexts() {
        return this.driver.actions.allTextContents(this.list.getByTestId('drive-explorer-row'));
    }

    /** The button that opens a folder in one click. */
    openFolderButton(name: string) {
        return this.driver.actions.getByTitle(this.modal, `Open ${name}`);
    }

    async verifyNotSupported(name: string) {
        await this.driver.expect.visible(this.row(name).getByText('Not supported'), {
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
