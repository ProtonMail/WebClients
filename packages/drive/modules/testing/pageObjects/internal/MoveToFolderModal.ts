import { ContextMenu, ContextMenuButtons } from './ContextMenu';
import { FileBrowser } from './FileBrowser';
import { FolderPickerModal } from './FolderPickerModal';
import { Toolbar, ToolbarButtons } from './Toolbar';
import { Section } from './constants';
import type { PageDriver } from './driver';

/** Paths start at `My files` or `Computers`, else in My files. */
const splitPath = (path: string[]): { location: 'My files' | 'Computers'; folders: string[] } => {
    const [first, ...rest] = path;
    if (first === 'My files' || first === 'Computers') {
        return { location: first, folders: rest };
    }
    return { location: 'My files', folders: path };
};

/** The move modal: the shared picker in folder mode, with "Move here". */
export class MoveToFolderModal extends FolderPickerModal {
    private readonly fileBrowser: FileBrowser;
    private readonly toolbar: Toolbar;
    private readonly contextMenu: ContextMenu;

    constructor(driver: PageDriver) {
        super(driver, { submit: 'Move here' });
        this.fileBrowser = new FileBrowser(driver);
        this.toolbar = new Toolbar(driver);
        this.contextMenu = new ContextMenu(driver);
    }

    /** Opens the folder at `path`, from `My files` or `Computers` (My files when it starts with neither). */
    async selectFolder(...path: string[]) {
        const { location, folders } = splitPath(path);
        await this.openPath(location, folders);
    }

    /** Opens a folder under `root`, a folder shared with the user. */
    async selectFolderUnder(root: string, ...path: string[]) {
        await this.openPath('Shared with me', [root, ...path]);
    }

    /**
     * Selects `filesToMove`, opens the move modal from the toolbar or the context menu, opens the folder and moves.
     * `root`: a computer's name, for a folder of that computer.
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

        const folders = options.expandFolder
            ? [options.expandFolder, options.folderToMoveTo]
            : [options.folderToMoveTo];
        if (options.root) {
            await this.openPath('Computers', [options.root, ...folders]);
        } else {
            await this.openPath('My files', folders);
        }

        await this.submit();
        await this.waitForClosed();
    }
}
