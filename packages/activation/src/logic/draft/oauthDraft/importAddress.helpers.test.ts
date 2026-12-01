import type { Address } from '@proton/shared/lib/interfaces/Address';

import { ImportType } from '../../../interface';
import { getIsImportAddressMissing } from './importAddress.helpers';

describe('getIsImportAddressMissing', () => {
    const address = { ID: 'address-id' } as Address;

    it.each([
        [[ImportType.MAIL]],
        [[ImportType.CALENDAR]],
        [[ImportType.CONTACTS]],
        [undefined],
        [[]],
        [[ImportType.DRIVE, ImportType.MAIL]],
    ])('is true without an available address for products %j', (products) => {
        expect(getIsImportAddressMissing(products, [])).toBe(true);
        expect(getIsImportAddressMissing(products, undefined)).toBe(true);
    });

    it('is false for a Drive-only import without an available address', () => {
        expect(getIsImportAddressMissing([ImportType.DRIVE], [])).toBe(false);
        expect(getIsImportAddressMissing([ImportType.DRIVE], undefined)).toBe(false);
    });

    it.each([[[ImportType.MAIL]], [[ImportType.CALENDAR]], [undefined], [[ImportType.DRIVE]]])(
        'is false with an available address for products %j',
        (products) => {
            expect(getIsImportAddressMissing(products, [address])).toBe(false);
        }
    );
});
