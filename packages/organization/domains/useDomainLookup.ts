import { useCallback, useEffect, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { getDomainLookup } from '@proton/shared/lib/api/domains';
import { getSilentApiWithAbort } from '@proton/shared/lib/api/helpers/customConfig';
import type { DomainLookup } from '@proton/shared/lib/domains/domainStepModel';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

interface LookupRequest {
    domainID: string;
    refreshCount: number;
}

export const useDomainLookup = (domainID?: string) => {
    const api = useApi();
    const isLookupEnabled = useFlag('DomainDnsLookup');
    const [lookup, setLookup] = useState<DomainLookup>();
    const [refreshCount, setRefreshCount] = useState(0);
    const [settledRequest, setSettledRequest] = useState<LookupRequest>();

    const refreshLookup = useCallback(() => {
        setRefreshCount((count) => {
            return count + 1;
        });
    }, []);

    useEffect(() => {
        if (!isLookupEnabled || !domainID) {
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
            .catch(noop)
            .finally(() => {
                if (abortController.signal.aborted) {
                    return;
                }
                setSettledRequest({ domainID, refreshCount });
            });

        return () => {
            abortController.abort();
        };
    }, [api, isLookupEnabled, domainID, refreshCount]);

    const isLookupSettled = settledRequest?.domainID === domainID && settledRequest?.refreshCount === refreshCount;
    const isLookupPending = isLookupEnabled && Boolean(domainID) && !isLookupSettled;

    return { lookup, refreshLookup, isLookupEnabled, isLookupPending };
};
