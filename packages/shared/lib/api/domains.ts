export const queryDomains = (params?: { Page: number; PageSize: number }) => ({
    url: 'domains',
    method: 'get',
    params,
});

export const getDomain = (domainID: string, refresh: boolean) => ({
    url: `domains/${domainID}`,
    method: 'get',
    params: { Refresh: +refresh },
});

export const getDomainRegistrar = (domainID: string) => ({
    url: `domains/${domainID}/registrar`,
    method: 'get',
});

export const getDomainLookup = (domainID: string) => ({
    url: `domains/${domainID}/lookup`,
    method: 'get',
});

export const queryDomainAddresses = (domainID: string, params?: { Page: number; PageSize: number }) => ({
    url: `domains/${domainID}/addresses`,
    method: 'get',
    params,
});

export const queryAvailableDomains = (Type?: string) => ({
    url: 'domains/available',
    method: 'get',
    params: { Type },
});

/**
 * Advisory check, run once when the admin submits the subdomain name. It takes no lock and reserves nothing:
 * `addDomain` re-runs every check under the organization lock and stays the authority.
 *
 * `Name` is the full name, for example `acme.onproton.me`, as for `addDomain`.
 */
export const querySubdomainAvailable = (Name: string) => ({
    url: 'domains/subdomain/available',
    method: 'get',
    params: { Name },
});

export const queryPremiumDomains = () => ({
    url: 'domains/premium',
    method: 'get',
});

export const addDomain = (data: { Name: string; AllowedForSSO?: boolean; AllowedForMail?: boolean }) => ({
    url: 'domains',
    method: 'post',
    data,
});

export const updateDomainFlags = (
    domainID: string,
    data: { AllowedForMail?: boolean; AllowedForSSO?: boolean; AllowedForExternalAddress?: boolean }
) => ({
    url: `domains/${domainID}/flags`,
    method: 'put',
    data,
});

export const updateCatchAll = (domainID: string, AddressID: string | null) => ({
    url: `domains/${domainID}/catchall`,
    method: 'put',
    data: { AddressID },
});

export const deleteDomain = (domainID: string) => ({
    url: `domains/${domainID}`,
    method: 'delete',
});
