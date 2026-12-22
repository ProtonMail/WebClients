import { describe } from 'vitest';

import { PhotoTags } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../utils/tests/driveTest';
import { scenario10 } from './photos.setup';

const { catBush, threeCats, videoTree, catDoor, protonMailLogo, burstOnly, rawOnly } = scenario10.photos;

describe('Photos filtering', () => {
    test.scoped({ url: '/photos', photosConfig: scenario10 });

    // Same check as e2e photos.test.ts "Should add photo to favorites".
    test('adds a photo to the favorites', async ({ photosPage }) => {
        await photosPage.hasMounted();

        await photosPage.verifyPhotoFavored(catDoor.name, false);
        await photosPage.markPhotoFavorite(catDoor.name);
        await photosPage.verifyPhotoFavored(catDoor.name, true);

        await photosPage.selectFiltering(PhotoTags.faves);

        await photosPage.verifyPhotosExist({ exists: true, photoNames: [catDoor.name] });
    });

    // Same check as e2e photos.test.ts "Each tag should properly filter out photos".
    test('filters the photos by tag', async ({ photosPage }) => {
        await photosPage.hasMounted();

        // The e2e test only checks the tagged photo is there: also check an untagged one is gone.
        await photosPage.selectFiltering(PhotoTags.faves);
        await photosPage.verifyPhotosExist({ photoNames: catBush.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: catDoor.name });

        await photosPage.selectFiltering(PhotoTags.video);
        await photosPage.verifyPhotosExist({ photoNames: videoTree.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: catDoor.name });

        await photosPage.selectFiltering(PhotoTags.live);
        await photosPage.verifyPhotosExist({ photoNames: threeCats.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: catDoor.name });

        await photosPage.selectFiltering(PhotoTags.burst);
        await photosPage.verifyPhotosExist({ photoNames: protonMailLogo.name });
        await photosPage.verifyPhotosExist({ photoNames: burstOnly.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: rawOnly.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: catDoor.name });

        await photosPage.selectFiltering(PhotoTags.raw);
        await photosPage.verifyPhotosExist({ photoNames: protonMailLogo.name });
        await photosPage.verifyPhotosExist({ photoNames: rawOnly.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: burstOnly.name });
        await photosPage.verifyPhotosExist({ exists: false, photoNames: catDoor.name });
    });
});

describe('preview photos', () => {
    test.scoped({ url: '/photos', photosConfig: scenario10 });
    const { catWindow, catBlackBack } = scenario10.photos;

    // Same check as e2e preview-photo.test.ts "should navigate to next file preview".
    test('goes to the next photos', async ({ photosPage, previewPage }) => {
        await photosPage.hasMounted();

        await photosPage.openPhotoPreview(catWindow.name);
        await previewPage.hasMounted();

        await previewPage.next();
        await previewPage.verifyPreviewText(catDoor.name);
        await previewPage.nextViaKeyboard();
        await previewPage.verifyPreviewText(catBlackBack.name);
    });

    // Same check as e2e preview-photo.test.ts "should navigate to previous file preview".
    test('goes to the previous photos', async ({ photosPage, previewPage }) => {
        await photosPage.hasMounted();

        await photosPage.openPhotoPreview(catBlackBack.name);
        await previewPage.hasMounted();

        await previewPage.previous();
        await previewPage.verifyPreviewText(catDoor.name);
        await previewPage.previousViaKeyboard();
        await previewPage.verifyPreviewText(catWindow.name);
    });
});
