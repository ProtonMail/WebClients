import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';

import { publicTest as test } from '../../utils/tests/publicTest';

// Same data as tests/drive/features/share/url/urlPage/folder-preview.test.ts.
const exampleTxt = {
    name: 'example.txt',
    content: { type: 'size', size: '12B' },
    mime: 'text/plain',
} satisfies FakeVolumeConfig[string];
const documentDocx = {
    name: 'document.docx',
    content: { type: 'size', size: '70B' },
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} satisfies FakeVolumeConfig[string];
// Quark's `protonLogoImage` (ProtonLogo.jpg), which the fake has no content for: a file of about its size, which is no
// image.
const protonLogoImage = { name: 'image.jpg', mime: 'image/jpeg', content: { type: 'size', size: '9KB' } } as const;
const brokenJpg = { ...protonLogoImage, name: 'broken.jpg' } satisfies FakeVolumeConfig[string];

describe('Public link', () => {
    describe('txt', () => {
        test.scoped({ volumeConfig: { exampleTxt } });

        // Same check as e2e folder-preview.test.ts "Should open single shared text file preview".
        test('opens the preview of a shared text file', async ({ myFilesPage, sharedUrlLinkPage }) => {
            await myFilesPage.open();
            const share = await myFilesPage.getPublicLink(exampleTxt.name);

            await sharedUrlLinkPage.open(share.link);

            await sharedUrlLinkPage.previewPage.hasMounted();
            await sharedUrlLinkPage.verifySinglePreviewName(exampleTxt.name);
            await sharedUrlLinkPage.previewPage.verifyMime('text');
            await sharedUrlLinkPage.previewPage.verifyTxtPreview(false);
        });
    });

    describe('docx', () => {
        test.scoped({ volumeConfig: { documentDocx } });

        // Same check as e2e folder-preview.test.ts "Should open single shared docx file preview".
        test('opens the preview of a shared docx file', async ({ myFilesPage, sharedUrlLinkPage }) => {
            await myFilesPage.open();
            const share = await myFilesPage.getPublicLink(documentDocx.name);

            await sharedUrlLinkPage.open(share.link);

            await sharedUrlLinkPage.previewPage.hasMounted();
            await sharedUrlLinkPage.verifySinglePreviewName(documentDocx.name);
        });
    });

    describe('broken image', () => {
        test.scoped({ volumeConfig: { brokenJpg } });

        // Same check as e2e folder-preview.test.ts "Should open broken image preview with info text".
        test('says that the preview of a broken image is not supported', async ({ myFilesPage, sharedUrlLinkPage }) => {
            await myFilesPage.open();
            const share = await myFilesPage.getPublicLink(brokenJpg.name);

            await sharedUrlLinkPage.open(share.link);

            await sharedUrlLinkPage.previewPage.hasMounted();
            await sharedUrlLinkPage.verifySinglePreviewName(brokenJpg.name);
            await sharedUrlLinkPage.previewPage.verifyBrokenPreview('Preview for this file type is not supported');
        });
    });
});
