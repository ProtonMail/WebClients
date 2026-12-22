import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

type FilePickerLocation = 'My files' | 'Shared with me' | 'Computers';
type FilePickerSortField = 'Name' | 'Modified' | 'Size';

/**
 * The shared file picker (`@proton/drive/public/drivePickerModal`), on both layouts: a modal with a table of rows on
 * large screens, and a full screen list below the `small` breakpoint (small screen). The same action has the same
 * method on both: the class finds the layout in the page and does it the way that layout does.
 *
 * A few members exist on one layout only, and say so.
 */
export class FilePickerModal extends BaseModal {
    /** The "Add" button of the footer: "Add", "Add 1 file", "Add 2 files". */
    readonly addButton: PageLocator;
    readonly cancelButton: PageLocator;
    /** The hidden file input behind the Upload button. */
    readonly uploadInput: PageLocator;

    /** Large screen: the scrolling table of the open folder. Only the rows in view are in the page. */
    readonly list: PageLocator;
    /** Large screen: the shadow at the bottom edge of the list while more rows are below. */
    readonly moreBelowShadow: PageLocator;
    /** Large screen: the loader the list shows until the first items of a folder load. */
    readonly loading: PageLocator;
    /** Large screen: the checkbox of the list header, which selects every file of the folder. */
    readonly headerCheckbox: PageLocator;

    /** Small screen: the title of the screen, which opens the location menu. */
    readonly locationButton: PageLocator;
    /** Small screen: the button that opens the sort menu. */
    readonly sortButton: PageLocator;
    /** The "N selected" toggle of the footer, which opens the list of picks. "Hide" on a small screen only. */
    readonly selectionToggle: PageLocator;
    /** The "Clear all" button of the list of picks, which empties it. On a large screen, the list is a dropdown. */
    readonly clearAllButton: PageLocator;
    /** The limit in the footer: "Up to N files" or "Up to N", and "Select up to N files" on a small screen. */
    readonly limitLabel: PageLocator;

    /** Every file and folder row in the page, on either layout. */
    private readonly rows: PageLocator;

    /** `submit`: the name of the button that confirms, for folder mode ("Move here", "Copy here"). */
    constructor(driver: PageDriver, options?: { submit?: string }) {
        super(driver, options);
        const { root, actions } = driver;

        this.addButton = this.modal.getByRole('button', { name: /^Add( \d+ files?)?$/ });
        this.cancelButton = this.modal.getByRole('button', { name: 'Cancel', exact: true });
        this.uploadInput = this.modal.getByTestId('file-picker-upload-input');

        this.list = this.modal.getByTestId('drive-explorer-scroll');
        this.moreBelowShadow = this.modal.getByTestId('file-picker-more-below');
        this.loading = this.modal.getByRole('status');
        this.headerCheckbox = this.modal.getByTestId('checkbox-select-all');

        // From the page, not the modal: an open menu is a dialog of its own, and the last one in the page.
        this.locationButton = root.getByRole('button', { name: /^(My files|Shared with me|Computers)$/ }).first();
        this.sortButton = root.getByRole('button', { name: /^Sort by / });
        this.selectionToggle = this.modal.getByRole('button', { name: /^(\d+ selected|Hide)$/ });
        this.clearAllButton = this.modal.getByRole('button', { name: 'Clear all', exact: true });
        this.limitLabel = this.modal.getByText(/^(Select up to|Up to) /);

        // Only one layout is in the page at a time. The small screen rows are looked up from the page for the same
        // reason as the menus above.
        this.rows = actions.or(this.list.getByTestId('drive-explorer-row'), root.getByTestId('file-picker-phone-row'));
    }

    /**
     * Whether the picker shows the small screen layout. Waits for either layout first: the large screen one has the
     * table, the small screen one has a sort button. That button is looked up in any dialog, not only the last one: a
     * menu of the small screen (or one still closing) is a dialog of its own, above the picker.
     */
    protected async isSmallScreen() {
        const { root, actions, expect } = this.driver;
        const smallScreenSort = root.getByRole('dialog').getByRole('button', { name: /^Sort by / });
        await expect.visible(actions.or(this.list, smallScreenSort).first(), {
            message: 'The file picker should show its list',
        });
        return (await actions.count(this.list)) === 0;
    }

    /** The row of a file or folder, by its exact name. */
    row(name: string) {
        return this.driver.actions.has(this.rows, this.driver.root.getByText(name, { exact: true }));
    }

    /**
     * The checkbox of a file row, or its radio when only one file can be picked. A file that can't be picked, or that
     * the limit leaves out, has none.
     */
    checkbox(name: string) {
        const row = this.row(name);
        return this.driver.actions.or(row.getByRole('checkbox'), row.getByRole('radio'));
    }

    /** The invisible button over a large screen row, which gets its clicks and key presses. */
    private activator(name: string) {
        return this.row(name).getByTestId('item-a11y-activator');
    }

    /**
     * Picks a file, or takes it off the picks: a click on the row, or a tap on its checkbox on a small screen. On
     * both layouts, nothing happens for a file that can't be picked. Use `openFolder` for a folder.
     */
    async pickFile(name: string) {
        if (await this.isSmallScreen()) {
            // Waits for the row first: a count right after the render could miss the checkbox.
            await this.driver.expect.visible(this.row(name));
            if ((await this.driver.actions.count(this.checkbox(name))) > 0) {
                await this.checkbox(name).click();
            } else if ((await this.driver.actions.count(this.row(name).getByRole('button'))) === 0) {
                // Not supported: the row is not a button. A folder row is, and a tap would open it.
                await this.row(name).click();
            }
        } else {
            await this.activator(name).click();
        }
    }

    /** Opens a folder: a click on the row, or a tap on a small screen. */
    async openFolder(name: string) {
        if (await this.isSmallScreen()) {
            await this.row(name).getByRole('button').click();
        } else {
            await this.activator(name).click();
        }
    }

    /** Double clicks a row: opens a folder, or picks a file alone. Large screen only. */
    async doubleClickRow(name: string) {
        await this.driver.actions.doubleClick(this.activator(name));
    }

    /** Sorts by a field: its column header, or the sort menu on a small screen. */
    async sortBy(field: FilePickerSortField) {
        if (await this.isSmallScreen()) {
            await this.sortButton.click();
            await this.driver.root.getByRole('button', { name: field, exact: true }).last().click();
        } else {
            await this.modal.getByRole('columnheader', { name: field }).getByText(field, { exact: true }).click();
        }
    }

    /** Lists another location: its tab, or the location menu of the title on a small screen. */
    async chooseLocation(location: FilePickerLocation) {
        if (await this.isSmallScreen()) {
            await this.locationButton.click();
            // The menu is the last in the page: the title button may have the same name.
            await this.driver.root.getByRole('button', { name: location, exact: true }).last().click();
        } else {
            await this.modal.getByRole('tab', { name: location }).click();
        }
    }

    /** Chooses files in the file dialog of the Upload button. */
    async chooseFilesToUpload(...files: { name: string; content: string }[]) {
        await this.driver.actions.uploadFiles(this.uploadInput, files);
    }

    async add() {
        await this.addButton.click();
    }

    /** Large screen: scrolls the list to its end. */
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
        return this.driver.actions.count(this.rows);
    }

    /** The text of the rows in the page, in order: the name first. */
    async rowTexts() {
        return this.driver.actions.allTextContents(this.rows);
    }

    /** Large screen: the button that opens a folder in one click. */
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
