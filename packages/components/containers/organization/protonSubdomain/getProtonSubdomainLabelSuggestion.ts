/** Slugifies an organization name into a subdomain label to pre-fill the claim with. May be empty. */
export const getProtonSubdomainLabelSuggestion = (organizationName: string) =>
    organizationName
        .normalize('NFD')
        .toLowerCase()
        .replace(/\s/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-/, '')
        .slice(0, 63)
        .replace(/-$/, '');
