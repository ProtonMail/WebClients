import { type Address, AddressByoeProvider } from '@proton/shared/lib/interfaces/Address';

import { ApiImportProvider } from '../api/api.interface';
import { generateMockAddress } from '../tests/data/addresses';
import { getBYOEAddressProvider } from './getBYOEAddressProvider';

const getByoeAddress = (ByoeProvider?: Address['ByoeProvider']): Address => ({
    ...generateMockAddress(1, true, undefined, true),
    ByoeProvider,
});

describe('getBYOEAddressProvider', () => {
    it('returns Google for a Google address', () => {
        expect(getBYOEAddressProvider(getByoeAddress(AddressByoeProvider.GOOGLE))).toBe(ApiImportProvider.GOOGLE);
    });

    it('returns Outlook for an Outlook address', () => {
        expect(getBYOEAddressProvider(getByoeAddress(AddressByoeProvider.OUTLOOK))).toBe(ApiImportProvider.OUTLOOK);
    });

    it.each([undefined, null])('falls back to Google when the provider is %s', (ByoeProvider) => {
        expect(getBYOEAddressProvider(getByoeAddress(ByoeProvider))).toBe(ApiImportProvider.GOOGLE);
    });
});
