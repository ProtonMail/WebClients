import type { CategoryLabelID } from '@proton/shared/lib/constants';

import type { SearchQuery } from './searchQuery';

export interface SearchFolder {
    id: string;
    name: string;
    /** A folder the user created, as opposed to the ones every mailbox has. */
    isCustom: boolean;
    /** How deep a custom folder sits in the folder tree, 0 for top-level folders. */
    depth: number;
}

export interface SearchLabel {
    id: string;
    name: string;
}

/** The user's labels, backed by the labels of the store. */
export interface SearchLabelSource {
    getLabels(): SearchLabel[];
}

/** The categories of the inbox tabs, in their order, backed by the category view settings. */
export interface SearchCategorySource {
    /** Empty without the category view. A disabled category has no tab: its mail shows in Primary. */
    getCategories(): CategoryLabelID[];
}

export type StandardSearchFolder = 'allMail' | 'inbox' | 'sent' | 'drafts' | 'starred' | 'archive';

/** The folders search can run in, backed by the folders and mail settings of the store. */
export interface SearchFolderSource {
    getStandardFolder(folder: StandardSearchFolder): SearchFolder;
    /** The user's folders in tree order, each parent before its subfolders. */
    getCustomFolders(): SearchFolder[];
    /** Any folder by its ID, including those the menu doesn't list (Trash, Spam…), or undefined if it isn't one. */
    getFolder(id: string): SearchFolder | undefined;
}

export interface SearchNavigation {
    showResults(query: SearchQuery): void;
    /** Leaves search, back to the folder. */
    showFolder(folderID: string): void;
}

/** Gives the time date presets and the custom range picker are relative to. */
export interface SearchClock {
    now(): Date;
}

/** Tells screen reader users about changes they may not see, such as a pill removed with Backspace. */
export interface SearchAnnouncer {
    announce(message: string): void;
}
