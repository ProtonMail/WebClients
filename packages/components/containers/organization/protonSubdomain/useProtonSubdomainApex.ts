import { useEffect, useState } from 'react';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import { queryAvailableDomains } from '@proton/shared/lib/api/domains';

/** `Type` value of `GET /domains/available` that returns the apexes Proton subdomains are claimed on. */
const DOMAINS_AVAILABLE_TYPE_SUBDOMAIN = 'subdomain';

interface ProtonSubdomainApex {
    /** The apex a subdomain is claimed under, e.g. `onproton.me`. Empty until it has been fetched. */
    apex: string;
    loading: boolean;
    /** The request failed, or the API returned no apex. Either way the claim flow has nothing to offer. */
    error: boolean;
}

/**
 * Reads the apex an organization claims its subdomain on. It is environment specific (`onproton.me` in production,
 * another domain in dev), so it is never hardcoded.
 *
 * Fetched here rather than alongside the domains every client loads at startup: those are needed by every user on
 * every plan to create an ordinary address, and must not be able to fail because of a route that only eligible
 * organizations ever use, or that is not deployed yet.
 */
const useProtonSubdomainApex = (): ProtonSubdomainApex => {
    const api = useSilentApi();
    const [state, setState] = useState<ProtonSubdomainApex>({ apex: '', loading: true, error: false });

    useEffect(() => {
        let mounted = true;

        const run = async () => {
            try {
                const { Domains = [] } = await api<{ Domains: string[] }>(
                    queryAvailableDomains(DOMAINS_AVAILABLE_TYPE_SUBDOMAIN)
                );
                if (mounted) {
                    // An empty list is as unusable as a failed request: there is no suffix to claim a name under.
                    setState({ apex: Domains[0] || '', loading: false, error: !Domains[0] });
                }
            } catch {
                if (mounted) {
                    setState({ apex: '', loading: false, error: true });
                }
            }
        };

        void run();

        return () => {
            mounted = false;
        };
    }, [api]);

    return state;
};

export default useProtonSubdomainApex;
