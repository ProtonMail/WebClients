import { beforeAll, describe, expect } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { publicTest as test } from '../../utils/tests/publicTest';
import { usePublicFolderStore } from './usePublicFolder.store';

// Same data as tests/drive/features/share/url/urlPage/folder-navigation.test.ts.
const deepFolders = {
    deepFolderStructure: {
        name: 'deepFolderStructure',
        children: {
            folder1: {
                name: 'folder1',
                children: {
                    folder2: {
                        name: 'folder2',
                        children: {
                            folder3: { name: 'folder3', children: { folder4: { name: 'folder4', children: {} } } },
                        },
                    },
                },
            },
        },
    },
} satisfies FakeVolumeConfig;

// Quark's `protonLogoImage` (ProtonLogo.jpg), which the fake has no content for: a file of about its size.
const protonLogoImage = { name: 'image.jpg', mime: 'image/jpeg', content: { type: 'size', size: '9KB' } } as const;

// Same data as tests/drive/features/share/url/urlPage/url-sorting.test.ts.
const sorting = {
    sharedSortingPreview: {
        name: 'sharedSortingPreview',
        children: {
            folder1: { name: 'folder1', children: {} },
            folder2: { name: 'folder2', children: {} },
            brokenJpg: { name: 'broken.jpg', content: { type: 'size', size: '0B' } },
            exampleTxt: { name: 'example.txt', content: { type: 'size', size: '12B' }, mime: 'text/plain' },
            indexHtml: { name: 'index.html', content: { type: 'size', size: '26B' }, mime: 'text/html' },
            confJson: { name: 'conf.json', content: { type: 'size', size: '30B' }, mime: 'application/json' },
            image: protonLogoImage,
            presentationPdf: {
                name: 'presentation.pdf',
                content: { type: 'size', size: '15KB' },
                mime: 'application/pdf',
            },
            bigFileTxt: { name: 'bigFile.txt', content: { type: 'size', size: '1MB' } },
        },
    },
} satisfies FakeVolumeConfig;

// Same data as tests/drive/features/share/url/urlPage/folder-preview.test.ts: `broken.jpg` is ProtonLogo.jpg there.
const preview = {
    sharedSortingPreview: {
        name: 'sharedSortingPreview',
        children: {
            ...sorting.sharedSortingPreview.children,
            brokenJpg: { ...protonLogoImage, name: 'broken.jpg' },
            documentDocx: {
                name: 'document.docx',
                content: { type: 'size', size: '70B' },
                mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            },
        },
    },
} satisfies FakeVolumeConfig;

describe('Public folder', () => {
    describe('navigation', () => {
        test.scoped({ volumeConfig: deepFolders });

        test.beforeEach(async ({ myFilesPage, sharedUrlLinkPage }) => {
            await myFilesPage.open();
            const { link } = await myFilesPage.getPublicLink('deepFolderStructure');
            await sharedUrlLinkPage.open(link);
        });

        // Same check as e2e folder-navigation.test.ts "should show correct breadcrumbs and navigate through them".
        test('shows the breadcrumbs and navigates through them', async ({ sharedUrlLinkPage }) => {
            await sharedUrlLinkPage.verifyFileBrowserIsLoaded();

            await sharedUrlLinkPage.fileBrowser.openItem('folder1');
            await sharedUrlLinkPage.verifyBreadcrumbsTexts('deepFolderStructure', 'folder1');

            await sharedUrlLinkPage.fileBrowser.openItem('folder2');
            await sharedUrlLinkPage.verifyBreadcrumbsTexts('deepFolderStructure', 'folder1', 'folder2');

            await sharedUrlLinkPage.fileBrowser.clickBreadcrumb('folder1');
            await sharedUrlLinkPage.verifyBreadcrumbsTexts('deepFolderStructure', 'folder1');
        });

        // Same check as e2e folder-navigation.test.ts "should show correct stacked breadcrumbs when going 5 levels deep".
        test('stacks the middle breadcrumbs 5 levels deep', async ({ sharedUrlLinkPage }) => {
            await sharedUrlLinkPage.openItems('folder1', 'folder2', 'folder3', 'folder4');
            await sharedUrlLinkPage.verifyBreadcrumbsTexts('deepFolderStructure', '...', 'folder3', 'folder4');
            await sharedUrlLinkPage.fileBrowser.clickBreadcrumb('...');
            await sharedUrlLinkPage.verifyStackedBreadcrumbsTexts('folder1', 'folder2');
        });
    });

    describe('sorting', () => {
        test.scoped({ volumeConfig: sorting });

        test.beforeEach(async ({ myFilesPage, sharedUrlLinkPage }) => {
            await myFilesPage.open();
            const share = await myFilesPage.getPublicLink('sharedSortingPreview');
            await sharedUrlLinkPage.open(share.link);
        });

        // Same check as e2e url-sorting.test.ts "should sort by Small -> large and large -> small + Z -> A and A -> Z via header".
        test('sorts by size and by name from the header', async ({ sharedUrlLinkPage }) => {
            const { fileBrowser } = sharedUrlLinkPage;
            await fileBrowser.sortBy('Size', SORT_DIRECTION.ASC);
            await fileBrowser.verifySorted([
                'folder1',
                'folder2',
                'broken.jpg',
                'example.txt',
                'index.html',
                'conf.json',
                'image.jpg',
                'presentation.pdf',
                'bigFile.txt',
            ]);
            await fileBrowser.sortBy('Size', SORT_DIRECTION.DESC);
            await fileBrowser.verifySorted([
                'bigFile.txt',
                'presentation.pdf',
                'image.jpg',
                'conf.json',
                'index.html',
                'example.txt',
                'broken.jpg',
                'folder1',
                'folder2',
            ]);
            await fileBrowser.sortBy('Name', SORT_DIRECTION.ASC);
            await fileBrowser.verifySorted([
                'folder1',
                'folder2',
                'bigFile.txt',
                'broken.jpg',
                'conf.json',
                'example.txt',
                'image.jpg',
                'index.html',
                'presentation.pdf',
            ]);
            await fileBrowser.sortBy('Name', SORT_DIRECTION.DESC);
            await fileBrowser.verifySorted([
                'folder2',
                'folder1',
                'presentation.pdf',
                'index.html',
                'image.jpg',
                'example.txt',
                'conf.json',
                'broken.jpg',
                'bigFile.txt',
            ]);
        });
    });

    describe('preview', () => {
        test.scoped({ volumeConfig: preview });

        test.beforeEach(async ({ myFilesPage, sharedUrlLinkPage }) => {
            await myFilesPage.open();
            const share = await myFilesPage.getPublicLink('sharedSortingPreview');
            await sharedUrlLinkPage.open(share.link);
        });

        // Same check as e2e folder-preview.test.ts "should navigate in file preview, and close via close button".
        test('moves to the previous files in the preview, and closes it', async ({ sharedUrlLinkPage }) => {
            await sharedUrlLinkPage.fileBrowser.sortBy('Size', SORT_DIRECTION.DESC);

            const items = await sharedUrlLinkPage.fileBrowser.getAllItemsName();

            await sharedUrlLinkPage.fileBrowser.openItem(items[6]);
            await sharedUrlLinkPage.previewPage.hasMounted();
            await sharedUrlLinkPage.previewPage.previous();
            await sharedUrlLinkPage.previewPage.verifyPreviewText(items[5]);
            await sharedUrlLinkPage.previewPage.previousViaKeyboard();
            await sharedUrlLinkPage.previewPage.verifyPreviewText(items[4]);
            await sharedUrlLinkPage.previewPage.close();
            await sharedUrlLinkPage.previewPage.verifyClosed();
        });
    });
});

describe('Large listing', () => {
    const items = Object.fromEntries(
        Array.from({ length: 100 }, (_, index) => [
            'file' + index,
            { ...{ mime: 'text/plain' }, name: 'file' + index + '.txt' },
        ])
    );
    test.scoped({ volumeConfig: { batch: { name: 'batch', children: items } } });

    let writes = 0;
    beforeAll(() =>
        usePublicFolderStore.subscribe((state, previous) => {
            if (state.folderItems.size > previous.folderItems.size) {
                writes++;
            }
        })
    );

    test('loads every file in a large listing', async ({ myFilesPage, sharedUrlLinkPage }) => {
        await myFilesPage.open();
        const share = await myFilesPage.getPublicLink('batch');
        await sharedUrlLinkPage.open(share.link);
        await expect.poll(() => usePublicFolderStore.getState().folderItems.size).toBe(100);
        expect(writes).toBeLessThan(100);
    });
});
