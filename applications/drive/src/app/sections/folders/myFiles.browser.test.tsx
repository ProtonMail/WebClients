import { describe } from 'vitest';

import { ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

describe('My files', () => {
    test.scoped({
        volumeConfig: {
            folder: { name: 'Projects', children: { file: { name: 'plan.txt', mime: 'text/plain' } } },
            file: { name: 'notes.txt', mime: 'text/plain' },
        },
    });

    test('lists the files of the root folder', async ({ fileBrowser }) => {
        await fileBrowser.verifyItemsExist('notes.txt', 'Projects');
        await fileBrowser.verifyItemsNotExist('plan.txt');
    });
});

describe('Link alternation', () => {
    // The e2e test opens `folder1`, then replaces the share id of its URL and loads that URL: the app starts again there.
    // The share is unknown: the fake fails the lookup of the folder, as the backend does (2061, Invalid ID).
    test.scoped({
        url: '/u/0/incorrect_value_to_be_changed==/folder/folder1',
        volumeConfig: { folder1: { name: 'folder1', children: {} } },
    });

    // Same check as e2e tests/drive/features/pages/my-files.test.ts "<url>/u/0/non_existing navigates to root".
    test('goes to the root of My files from a folder URL with an unknown share', async ({
        toolbar,
        fileBrowser,
        notifications,
    }) => {
        // As the e2e `myFilesPage.hasMounted`, once the app has loaded.
        await toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });
        await fileBrowser.verifyBreadcrumbTexts('My files');
        await fileBrowser.verifyItemsExist('folder1');
        // The app shows the error of the failed lookup before going to the root.
        await notifications.verifyErrorText('Invalid ID');
    });
});
