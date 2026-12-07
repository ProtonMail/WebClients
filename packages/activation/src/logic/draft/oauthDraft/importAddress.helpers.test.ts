import type { Address } from '@proton/shared/lib/interfaces/Address';

import { ImportType } from '../../../interface';
import { hasValidAddressForImport } from './importAddress.helpers';

describe('hasValidAddressForImport', () => {
    const address = { ID: 'address-id' } as Address;

    it.each([
        [[ImportType.MAIL]],
        [[ImportType.CALENDAR]],
        [[ImportType.CONTACTS]],
        [undefined],
        [[]],
        [[ImportType.DRIVE, ImportType.MAIL]],
    ])('is false without an available address for products %j', (products) => {
        expect(hasValidAddressForImport(products, [])).toBe(false);
        expect(hasValidAddressForImport(products, undefined)).toBe(false);
    });

    it('is true for a Drive-only import without an available address', () => {
        expect(hasValidAddressForImport([ImportType.DRIVE], [])).toBe(true);
        expect(hasValidAddressForImport([ImportType.DRIVE], undefined)).toBe(true);
    });

    it.each([[[ImportType.MAIL]], [[ImportType.CALENDAR]], [undefined], [[ImportType.DRIVE]]])(
        'is true with an available address for products %j',
        (products) => {
            expect(hasValidAddressForImport(products, [address])).toBe(true);
        }
    );
});
