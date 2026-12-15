import { type Address, AddressByoeProvider } from '@proton/shared/lib/interfaces/Address';

import { ApiImportProvider } from '../api/api.interface';

/**
 * Provider a BYOE address is connected through. Works for disconnected addresses too: the backend
 * returns it on the address, there is no sync to read it from.
 *
 * Gmail was the only BYOE provider before the backend exposed `ByoeProvider`, so an address without it is Google.
 */
export const getBYOEAddressProvider = (address: Address): ApiImportProvider => {
    switch (address.ByoeProvider) {
        case AddressByoeProvider.OUTLOOK:
            return ApiImportProvider.OUTLOOK;
        default:
            return ApiImportProvider.GOOGLE;
    }
};
