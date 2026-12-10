import { useCallback, useEffect, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { getDomainLookup } from '@proton/shared/lib/api/domains';
import { getSilentApiWithAbort } from '@proton/shared/lib/api/helpers/customConfig';
import type { DomainLookup } from '@proton/shared/lib/domains/domainStepModel';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

export const useDomainLookup = (domainID?: string) => {
    const api = useApi();
    const isEnabled = useFlag('DomainDnsLookup');
    const [lookup, setLookup] = useState<DomainLookup>();
    const [refreshCount, setRefreshCount] = useState(0);

    const refreshLookup = useCallback(() => {
        setRefreshCount((count) => {
            return count + 1;
        });
    }, []);

    useEffect(() => {
        if (!isEnabled || !domainID) {
            return;
        }

        const abortController = new AbortController();
        const silentApi = getSilentApiWithAbort(api, abortController.signal);
        silentApi<DomainLookup>(getDomainLookup(domainID))
            .then((result) => {
                if (abortController.signal.aborted) {
                    return;
                }
                setLookup(result);
            })
            .catch(noop);

        return () => {
            abortController.abort();
        };
    }, [api, isEnabled, domainID, refreshCount]);

    return { lookup, refreshLookup };
};
