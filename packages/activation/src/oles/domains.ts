import { getZoneManagerDetails } from '@proton/shared/lib/domains/zoneManagerDetails';
import { ZoneManager } from '@proton/shared/lib/domains/zoneManagers';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

export const DEFAULT_REGISTRAR_ID = 0;

const findDomainName = (domainNames: string[], domainName: string | undefined) =>
    domainName ? domainNames.find((name) => name.toLowerCase() === domainName.toLowerCase()) : undefined;

/**
 * Returns the provider's spelling of the selected domain, else the first domain.
 */
export const resolveMigrationDomainName = (
    domainNames: string[],
    selectedDomainName: string | undefined
): string | undefined => findDomainName(domainNames, selectedDomainName) ?? domainNames[0];

export const sortMigrationDomainNames = (domainNames: string[], adminDomainName: string | undefined): string[] => {
    const isAdminDomain = (name: string) => name.toLowerCase() === adminDomainName?.toLowerCase();
    return [...domainNames].sort(
        (a, b) =>
            Number(isAdminDomain(b)) - Number(isAdminDomain(a)) ||
            a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
};

export const KNOWN_REGISTRARS = new Map<number, ZoneManager>([
    [1068, ZoneManager.NAMECHEAP],
    [1910, ZoneManager.CLOUDFLARE],
    [1861, ZoneManager.PORKBUN],
    [468, ZoneManager.AMAZON_ROUTE_53],
    [4316, ZoneManager.AMAZON_ROUTE_53],
    [1154, ZoneManager.BLUEHOST],
    [81, ZoneManager.GANDI],
    [1696, ZoneManager.HOSTPOINT],
    [433, ZoneManager.OVH],
    [146, ZoneManager.GODADDY],
    [1659, ZoneManager.GODADDY],
    [3786, ZoneManager.GODADDY],
    [895, ZoneManager.SQUARESPACE],
    [3827, ZoneManager.SQUARESPACE],
]);

export const DEFAULT_REGISTRAR = { name: 'Other', url: getKnowledgeBaseUrl('/mail/custom-email-domain') };

export const getRegistrarByIANAId = (id: number | undefined) => {
    if (id === undefined) {
        return undefined;
    }

    const zoneManager = KNOWN_REGISTRARS.get(id);
    if (!zoneManager) {
        return undefined;
    }

    const { name, knowledgeBaseUrl } = getZoneManagerDetails(zoneManager);
    return { id, name, url: knowledgeBaseUrl };
};
