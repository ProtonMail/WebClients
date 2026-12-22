import { FilePickerModal } from './FilePickerModal';
import type { PageDriver, PageLocator } from './driver';

type FolderPickerLocation = 'My files' | 'Shared with me' | 'Computers';

/**
 * The shared picker in folder mode, behind the move and copy modals: the user opens the folder the items go to, then
 * confirms with "Move here" or "Copy here". The picker opens in the items' folder.
 */
export class FolderPickerModal extends FilePickerModal {
    readonly newFolderButton: PageLocator;

    constructor(driver: PageDriver, { submit }: { submit: string }) {
        super(driver, { submit });
        this.newFolderButton = this.modal.getByRole('button', { name: 'New folder', exact: true });
    }

    /** Exercise the original dialog during the rollout. */
    async submitInDirectoryTree(folder: string, button: 'Move' | 'Make a copy') {
        await this.driver.expect.visible(this.directoryTree);
        await this.selectInDirectoryTree([folder]);
        await this.modal.getByRole('button', { name: button, exact: true }).click();
        await this.waitForClosed();
    }

    /** The open folder: the last crumb of the breadcrumb. Large screen only. */
    private crumb(name: string) {
        return this.modal.getByRole('navigation', { name: 'Breadcrumb' }).getByText(name, { exact: true });
    }

    /**
     * Opens the folders of `path` one after the other, from the root of `location`: the last one is where the items
     * go. Large screen only, like the breadcrumb it checks.
     */
    async openPath(location: FolderPickerLocation, path: string[]) {
        await this.waitForOpened();
        await this.goToLocationRoot(location);
        // Move and Copy callers can name the location itself as the destination.
        if (path.length === 1 && path[0] === location) {
            return;
        }
        for (const name of path) {
            await this.driver.expect.visible(this.row(name), { message: `"${name}" should be listed` });
            await this.openFolder(name);
            await this.driver.expect.visible(this.crumb(name), { message: `"${name}" should be open` });
        }
    }

    /**
     * Lists the root of `location`: its tab when the picker offers several locations (copy), else the first crumb of
     * the breadcrumb, which is the only location (move).
     */
    private async goToLocationRoot(location: FolderPickerLocation) {
        if ((await this.driver.actions.count(this.locationTab(location))) > 0) {
            await this.chooseLocation(location);
            return;
        }
        const rootCrumb = this.crumb(location);
        await this.driver.expect.visible(rootCrumb, { message: `The picker should be in "${location}"` });
        await rootCrumb.click();
    }

    private locationTab(location: FolderPickerLocation) {
        return this.modal.getByRole('tab', { name: location });
    }

    /** The picker offers these locations as tabs; none for a single location. Large screen only. */
    async verifyLocations(locations: FolderPickerLocation[]) {
        await this.waitForOpened();
        await this.driver.expect.count(this.modal.getByRole('tab'), locations.length, {
            message: `The picker should offer ${locations.length} location tabs`,
        });
        for (const location of locations) {
            await this.driver.expect.visible(this.locationTab(location));
        }
    }

    /** Creates a folder in the open one, named inline; the picker then opens it. */
    async createNewFolder(folderName: string) {
        await this.newFolderButton.click();
        await this.modal.getByRole('textbox', { name: 'Folder name' }).fill(folderName);
        await this.modal.getByRole('button', { name: 'Create', exact: true }).click();
        const currentFolder = (await this.isSmallScreen())
            ? this.modal.getByText(folderName, { exact: true })
            : this.crumb(folderName);
        await this.driver.expect.visible(currentFolder, { message: `"${folderName}" should be open` });
    }

    async verifyCreateNewFolderDisabled() {
        await this.driver.expect.enabled(this.newFolderButton, false, {
            message: 'New folder should be disabled',
        });
    }

    /** Why the open folder can't be picked, next to the disabled submit button. */
    async verifyBlockedReason(text: string) {
        await this.driver.expect.visible(this.modal.getByText(text, { exact: true }), {
            message: `The picker should say "${text}"`,
        });
    }

    /** The picker opened in `location` (the breadcrumb's first crumb), in the folder `folder` if given. Large screen only. */
    async verifyOpenedIn(location: FolderPickerLocation, folder?: string) {
        await this.waitForOpened();
        await this.driver.expect.visible(this.crumb(location), { message: `The picker should open in "${location}"` });
        if (folder) {
            await this.driver.expect.visible(this.crumb(folder), { message: `The picker should open in "${folder}"` });
        }
    }

    async verifyNotListed(name: string) {
        // Not while loading: the row could still come.
        await this.waitToFinishLoading();
        await this.driver.expect.count(this.row(name), 0, { message: `"${name}" should not be listed` });
    }
}
