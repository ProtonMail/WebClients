import { useApi } from '@proton/app-context/useApi';

import { getMailImportTrialEligibility } from '../../api/api';
import type { ApiMailImportTrialEligibility } from '../../api/api.interface';

/** Check before each connection attempt. If the check fails, use the regular connection flow. */
export const useMailImportTrialEligibility = () => {
    const api = useApi();

    return async () => {
        try {
            const { Eligible } = await api<ApiMailImportTrialEligibility>(getMailImportTrialEligibility());
            return Eligible === true;
        } catch {
            return false;
        }
    };
};
