import { c } from 'ttag';

import { ZONE_APEX } from './constants';
import type { DnsRecord } from './dnsRecords';

export enum ZoneManager {
    AMAZON_ROUTE_53 = 'amazon-route-53',
    BLUEHOST = 'bluehost',
    CLOUDFLARE = 'cloudflare',
    GANDI = 'gandi',
    GODADDY = 'godaddy',
    HOSTPOINT = 'hostpoint',
    INFOMANIAK = 'infomaniak',
    NAMECHEAP = 'namecheap',
    OVH = 'ovh',
    PORKBUN = 'porkbun',
    SQUARESPACE = 'squarespace',
    WIX = 'wix',
}

export interface ZoneManagerOverrides {
    formatHostname?: (hostname: string, domainName: string) => string;
    formatValue?: (record: DnsRecord) => string;
}

const blankApexHostnameOverrides: ZoneManagerOverrides = {
    formatHostname: (hostname) =>
        hostname === ZONE_APEX ? c('Label for domain setup').t`Leave field blank` : hostname,
};

const zoneManagerOverrides: Partial<Record<ZoneManager, ZoneManagerOverrides>> = {
    [ZoneManager.WIX]: blankApexHostnameOverrides,
    [ZoneManager.PORKBUN]: blankApexHostnameOverrides,
    [ZoneManager.AMAZON_ROUTE_53]: blankApexHostnameOverrides,
    [ZoneManager.INFOMANIAK]: blankApexHostnameOverrides,
    [ZoneManager.OVH]: blankApexHostnameOverrides,
};

export const getZoneManagerOverrides = (zoneManager?: ZoneManager): ZoneManagerOverrides => {
    if (zoneManager === undefined) {
        return {};
    }
    return zoneManagerOverrides[zoneManager] ?? {};
};
