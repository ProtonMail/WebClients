import { c } from 'ttag';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import type { MenuItem } from './MenuViewModel';
import { MenuViewModel } from './MenuViewModel';
import type { PillDescription, PillState } from './PillViewModel';
import { PillViewModel } from './PillViewModel';
import type { SearchMenuOwner, SearchMenuParent } from './SearchMenuOwner';
import type { SearchFolder, SearchFolderSource, StandardSearchFolder } from './searchDialogSources';

const STANDARD_FOLDERS_IN_MENU: StandardSearchFolder[] = ['allMail', 'inbox', 'sent', 'drafts', 'starred', 'archive'];

interface FolderPillState extends PillState {
    folder: SearchFolder;
    /** The folders to search in, set while the menu is open. */
    menu: PublicOf<MenuViewModel> | undefined;
}

const describeFolder = (folder: SearchFolder): PillDescription => {
    const folderName = folder.name;
    return {
        icon: { folder },
        text: { value: folderName },
        // translator: Label of the button that shows and changes the folder a search runs in, e.g. "Searching in All mail. Change folder"
        label: c('Action').t`Searching in ${folderName}. Change folder`,
    };
};

const toMenuItem = (folder: SearchFolder, index: number, folders: readonly SearchFolder[], current: SearchFolder) => {
    const isFirstCustomFolder = folder.isCustom && !folders[index - 1]?.isCustom;
    const item: MenuItem = {
        id: folder.id,
        label: folder.name,
        icon: { folder },
        depth: folder.depth,
        checked: folder.id === current.id,
        startsGroup: isFirstCustomFolder ? { heading: c('Label').t`Folders` } : undefined,
    };
    return item;
};

/** The first pill of a search: the folder it runs in, which its menu changes. It can't be removed. */
export class FolderPillViewModel extends PillViewModel<FolderPillState> implements SearchMenuOwner {
    private readonly parent: SearchMenuParent;

    private readonly folderSource: SearchFolderSource;

    constructor(folder: SearchFolder, parent: SearchMenuParent, folderSource: SearchFolderSource) {
        super({ id: 'folder', ...describeFolder(folder) }, { folder, menu: undefined });
        this.parent = parent;
        this.folderSource = folderSource;
    }

    get folder(): SearchFolder {
        return this.state.folder;
    }

    /** Opens the menu of folders, opening search first if it's closed, or closes it. */
    toggleMenu() {
        if (this.state.menu) {
            this.closeMenu();
            this.parent.requestFieldFocus();
            return;
        }
        if (!this.parent.menuOpening(this)) {
            return;
        }
        const current = this.state.folder;
        const folders = [
            ...STANDARD_FOLDERS_IN_MENU.map((folder) => {
                return this.folderSource.getStandardFolder(folder);
            }),
            ...this.folderSource.getCustomFolders(),
        ];
        const menu = new MenuViewModel({
            items: folders.map((folder, index) => {
                return toMenuItem(folder, index, folders, current);
            }),
            highlightedIndex: folders.findIndex((folder) => {
                return folder.id === current.id;
            }),
            onPick: (index) => {
                this.pickFolder(folders[index]);
            },
        });
        this.update({ menu });
    }

    closeMenu() {
        if (!this.state.menu) {
            return;
        }
        this.update({ menu: undefined });
        this.parent.menuClosed(this);
    }

    highlightNext() {
        this.state.menu?.highlightNext();
    }

    highlightPrevious() {
        this.state.menu?.highlightPrevious();
    }

    pickHighlighted() {
        this.state.menu?.pickHighlighted();
    }

    private pickFolder(folder: SearchFolder) {
        if (folder.id !== this.state.folder.id) {
            this.describe(describeFolder(folder));
            this.update({ folder });
        }
        this.closeMenu();
    }
}
