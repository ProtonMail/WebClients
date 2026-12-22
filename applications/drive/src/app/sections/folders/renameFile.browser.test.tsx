import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { NotificationsText, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/actions/rename/rename-file.test.ts.
const file = { name: 'file.txt', content: { type: 'empty' } } satisfies FakeVolumeConfig[string];

describe('rename file', () => {
    describe('Two files', () => {
        const sameName = 'sameName.txt';
        test.scoped({ volumeConfig: { file, sameNameFile: { ...file, name: sameName } } });

        // Same check as e2e rename-file.test.ts "fails if the name already exists".
        test('fails if the name already exists', async ({ notifications, myFilesPage, toolbar }) => {
            // As the e2e `myFilesPage.open`, once the app has loaded.
            await toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });

            await myFilesPage.rename({ itemName: file.name, newName: sameName });
            await notifications.verifyErrorText(`${NotificationsText.errorSameName}`);
        });
    });
});
