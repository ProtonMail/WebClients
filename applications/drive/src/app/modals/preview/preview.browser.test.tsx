import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/preview/preview-sizes.test.ts.
const nonPreviewable = {
    name: 'nonPreviewable.bin',
    mime: 'application/octet-stream',
    content: { type: 'size', size: '1B' },
} as const;
const bigTextFile = { name: '4mb.txt', mime: 'text/plain', content: { type: 'size', size: '4MB' } } as const;
const tooLarge = { name: 'tooLarge.jpeg', mime: 'image/jpeg', content: { type: 'size', size: '104MB' } } as const;

// As the e2e `PreviewText`.
const PreviewText = {
    unsupportedPreview: 'Preview for this file type is not supported',
    tooLarge: 'This file is too large to preview',
};

describe('preview max size', () => {
    describe('Non-preview', () => {
        test.scoped({ volumeConfig: { nonPreviewable } satisfies FakeVolumeConfig });

        // Same check as e2e preview-sizes.test.ts "should show broken image, text, and download button for non-previewable files".
        test('shows no preview, with a download button, for a file type it cannot preview', async ({
            fileBrowser,
            previewPage,
        }) => {
            await fileBrowser.openItem(nonPreviewable.name);
            await previewPage.verifyPreviewText(nonPreviewable.name);
            await previewPage.verifyBrokenPreview(PreviewText.unsupportedPreview);
        });
    });

    describe('Above 2MB', () => {
        test.scoped({ volumeConfig: { bigTextFile } satisfies FakeVolumeConfig });

        // Same check as e2e preview-sizes.test.ts "should show broken image, text, and download button for text files above 2MB".
        test('shows no preview, with a download button, for a text file above 2 MB', async ({
            fileBrowser,
            previewPage,
        }) => {
            await fileBrowser.openItem(bigTextFile.name);
            await previewPage.verifyPreviewText(bigTextFile.name);
            await previewPage.verifyBrokenPreview(PreviewText.tooLarge);
        });
    });

    describe('Large image', () => {
        test.scoped({ volumeConfig: { tooLarge } satisfies FakeVolumeConfig });

        // Same check as e2e preview-sizes.test.ts "should show broken image, text, and download button for files above 100MB".
        test('shows no preview, with a download button, for a file above 100 MB', async ({
            fileBrowser,
            previewPage,
        }) => {
            await fileBrowser.openItem(tooLarge.name);
            await previewPage.verifyPreviewText(tooLarge.name);
            await previewPage.verifyBrokenPreview(PreviewText.tooLarge);
        });
    });
});

const unreadableVideo = { name: 'broken.mp4', mime: 'video/mp4', content: { type: 'size', size: '1B' } } as const;

describe('video diagnostics', () => {
    test.scoped({ volumeConfig: { unreadableVideo }, featureFlags: ['DriveWebVideoStreaming'] });

    test('keeps the export available when the preview cannot read the video', async ({ fileBrowser, previewPage }) => {
        await fileBrowser.openItem(unreadableVideo.name);
        await previewPage.verifyPreviewText(unreadableVideo.name);
        await previewPage.openVideoDiagnostics();
        await previewPage.verifyVideoLogExportAvailable();
        await previewPage.expandVideoPerformance();
        await previewPage.closeVideoDiagnostics();
        await previewPage.close();
    });
});

describe('standard video preview', () => {
    const standardVideo = { ...unreadableVideo, name: 'standard.mp4' };
    test.scoped({ volumeConfig: { standardVideo } });

    test('does not expose diagnostics when streaming is disabled', async ({ fileBrowser, previewPage }) => {
        await fileBrowser.openItem(standardVideo.name);
        await previewPage.verifyPreviewText(standardVideo.name);
        await previewPage.verifyVideoDiagnosticsHidden();
    });
});
