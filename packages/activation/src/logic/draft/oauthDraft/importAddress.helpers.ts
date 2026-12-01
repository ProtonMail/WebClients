import type { Address } from '@proton/shared/lib/interfaces/Address';

import { ImportType } from '../../../interface';

/** Message of the error the importer thunk rejects with when no Proton address can receive the import */
export const MISSING_ADDRESS_ERROR_MESSAGE = 'Missing address';

/**
 * Mail, calendar and contacts imports need a Proton address to import into. Only a Drive-only
 * import can run without one, so an external user can still import Drive files.
 */
export const getIsImportAddressMissing = (
    products: ImportType[] | undefined,
    availableAddresses: Address[] | undefined
) => {
    const isDriveOnly = !!products?.length && products.every((product) => product === ImportType.DRIVE);
    return !isDriveOnly && !availableAddresses?.length;
};
