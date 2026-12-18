import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/folder-tree.test.ts (quark's predefined files, by name and type).
const config = {
    main: {
        name: 'mainFolder',
        children: {
            pdf: { name: 'presentation.pdf', mime: 'application/pdf' },
            doc: { name: 'doc.protondoc', mime: 'application/vnd.proton.doc', content: { type: 'empty' } },
            folder1: { name: 'folder1', children: { video: { name: 'video.mp4', mime: 'video/mp4' } } },
            folder2: { name: 'folder2', children: { image: { name: 'image.jpg', mime: 'image/jpeg' } } },
        },
    },
} satisfies FakeVolumeConfig;

const breadcrumbs = ['My files', config.main.name];
const expandedFolders = ['folder1', 'folder2'];
const folderData = [...expandedFolders, 'doc.protondoc', 'presentation.pdf'];

describe('Sidebar folder tree', () => {
    test.scoped({ volumeConfig: config });

    test.beforeEach(async ({ sidebar }) => {
        await sidebar.expandSection('My files');
    });

    // Same check as e2e tests/drive/features/folder-tree.test.ts "Single click in sidebar should open folder details".
    test('opens a folder on a single click', async ({ sidebar, fileBrowser }) => {
        await sidebar.selectFolder(config.main.name);
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyBreadcrumbTexts(...breadcrumbs);
        await sidebar.verifyFolderData(folderData);
    });

    // Same check as e2e tests/drive/features/folder-tree.test.ts "Double click in sidebar should open folder details and expand folder tree".
    test('opens a folder and expands it on a double click', async ({ sidebar, fileBrowser }) => {
        await sidebar.doubleClickFolder(config.main.name);
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyBreadcrumbTexts(...breadcrumbs);
        await sidebar.verifyFolderData(folderData);
        await sidebar.verifyExpandedFolder(expandedFolders);
    });
});
