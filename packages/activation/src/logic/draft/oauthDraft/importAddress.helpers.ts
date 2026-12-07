import type { Address } from '@proton/shared/lib/interfaces/Address';

import { ImportType } from '../../../interface';

/** Message of the error the importer thunk rejects with when the import has no address to import into */
export const MISSING_ADDRESS_ERROR_MESSAGE = 'Missing address';

/**
 * True when the import can go ahead address-wise: a Drive-only import needs no address, and any other
 * import needs at least one of the available addresses (see `useAvailableAddresses`) to import into.
 */
export const hasValidAddressForImport = (
    products: ImportType[] | undefined,
    availableAddresses: Address[] | undefined
) => {
    const isDriveOnly = !!products?.length && products.every((product) => product === ImportType.DRIVE);
    return isDriveOnly || !!availableAddresses?.length;
};
