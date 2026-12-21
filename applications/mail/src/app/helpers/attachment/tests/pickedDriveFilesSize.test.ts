import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import { ATTACHMENT_MAX_SIZE } from '@proton/mail-composer/constants';

import { createAttachmentByteBudget, isPickedBatchTooBig } from '../pickedDriveFilesSize';

const pickedFile = (size: number | undefined): PickedFile => {
    return { uid: 'a', name: 'a.pdf', size, modificationTime: new Date(), hasSignatureIssues: false };
};

describe('isPickedBatchTooBig', () => {
    it('is too big once the listed sizes plus what is in the email pass the limit', () => {
        expect(isPickedBatchTooBig([pickedFile(10), pickedFile(5)], ATTACHMENT_MAX_SIZE - 14)).toBe(true);
        expect(isPickedBatchTooBig([pickedFile(10), pickedFile(5)], ATTACHMENT_MAX_SIZE - 15)).toBe(false);
    });

    it('counts a file with no listed size as nothing', () => {
        expect(isPickedBatchTooBig([pickedFile(undefined)], ATTACHMENT_MAX_SIZE)).toBe(false);
    });
});

describe('createAttachmentByteBudget', () => {
    it('takes bytes up to exactly the room left', () => {
        const budget = createAttachmentByteBudget(ATTACHMENT_MAX_SIZE - 8);

        expect(budget.take(4)).toBe(true);
        expect(budget.take(4)).toBe(true);
        expect(budget.take(1)).toBe(false);
    });

    it('takes nothing when the bytes do not fit, so a smaller amount still can', () => {
        const budget = createAttachmentByteBudget(ATTACHMENT_MAX_SIZE - 8);

        expect(budget.take(9)).toBe(false);
        expect(budget.take(8)).toBe(true);
    });

    it('makes room again for bytes given back', () => {
        const budget = createAttachmentByteBudget(ATTACHMENT_MAX_SIZE - 8);
        budget.take(8);

        budget.giveBack(5);

        expect(budget.take(5)).toBe(true);
        expect(budget.take(1)).toBe(false);
    });

    it('has no room at all when the email is already full', () => {
        const budget = createAttachmentByteBudget(ATTACHMENT_MAX_SIZE);

        expect(budget.take(1)).toBe(false);
        expect(budget.take(0)).toBe(true);
    });
});
