import { BaseModal } from './BaseModal';
import { ContextMenu, ContextMenuButtons } from './ContextMenu';
import { CreateFolderModal } from './CreateFolderModal';
import { FileBrowser } from './FileBrowser';
import { Toolbar, ToolbarButtons } from './Toolbar';
import { Section } from './constants';
import type { PageDriver } from './driver';

export class MoveToFolderModal extends BaseModal {
    private readonly createFolderModal: CreateFolderModal;
    private readonly fileBrowser: FileBrowser;
    private readonly toolbar: Toolbar;
    private readonly contextMenu: ContextMenu;
    private readonly createNewFolderButton = this.modal.getByRole('button', { name: 'New folder' });

    constructor(driver: PageDriver) {
        super(driver, { submit: 'Move' });
        this.createFolderModal = new CreateFolderModal(driver);
        this.fileBrowser = new FileBrowser(driver);
        this.toolbar = new Toolbar(driver);
        this.contextMenu = new ContextMenu(driver);
    }

    async verifyCreateNewFolderDisabled() {
        await this.driver.expect.enabled(this.createNewFolderButton, false, {
            message: 'Create new folder button should be disabled',
        });
    }

    async createNewFolder(folderName: string) {
        await this.createNewFolderButton.click();
        await this.createFolderModal.createFolder(folderName);
        // The app selects the new folder only after an async expand of its parent;
        // submitting earlier moves items into the parent instead.
        await this.verifyDirectoryTreeItemSelected(folderName);
    }

    async selectFolder(...path: string[]) {
        await this.selectInDirectoryTree(path);
    }

    /** Selects a folder under a tree root other than My files, such as a folder shared with the user. */
    async selectFolderUnder(root: string, ...path: string[]) {
        await this.selectInDirectoryTree(path, { root });
    }

    /** Expects the tree to start at `root` alone: none of My files, Computers and Shared with me shows besides it. */
    async verifyTreeRoot(root: string) {
        await this.waitForOpened();
        const names = this.directoryTree.getByTestId('directorytree-item-name');
        await this.driver.expect.visible(names.getByText(root, { exact: true }), {
            message: `The move tree should start at "${root}"`,
        });
        for (const other of ['My files', 'Computers', 'Shared with me'].filter((name) => name !== root)) {
            await this.driver.expect.count(names.getByText(other, { exact: true }), 0, {
                message: `The move tree should not show "${other}"`,
            });
        }
    }

    /**
     * @param filesToMove an array of strings (can be a single file).
     * @param options an object that accepts an optional expand folder, and a required folder to move object.
     * @param usingComponent defaults to toolbar, can be changed to context as well.
     */
    async moveToFolder(
        filesToMove: string[],
        options: { expandFolder?: string; folderToMoveTo: string; root?: string },
        usingComponent: Section = Section.toolbar
    ) {
        await this.fileBrowser.selectItems(...filesToMove);

        if (usingComponent === Section.toolbar) {
            await this.toolbar.click(ToolbarButtons.moveTo);
        } else if (usingComponent === Section.context) {
            await this.fileBrowser.openContextMenu(filesToMove[0]);
            await this.contextMenu.click(ContextMenuButtons.moveToFolder);
        }

        const path = options.expandFolder ? [options.expandFolder, options.folderToMoveTo] : [options.folderToMoveTo];
        await this.selectInDirectoryTree(path, { root: options.root });

        await this.submit();
        await this.waitForClosed();
    }
}
