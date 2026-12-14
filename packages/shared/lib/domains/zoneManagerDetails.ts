import { getDomain } from 'tldts';

import { getKnowledgeBaseUrl } from '../helpers/url';
import { ZoneManager } from './zoneManagers';

export interface ZoneManagerDetails {
    name: string;
    knowledgeBaseUrl: string;
    getDnsConsoleUrl: (domainName: string) => string;
}

const getEncodedRegistrableDomain = (domainName: string) => encodeURIComponent(getDomain(domainName) ?? domainName);

const zoneManagerDetails: Record<ZoneManager, ZoneManagerDetails> = {
    [ZoneManager.AMAZON_ROUTE_53]: {
        name: 'Amazon',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-aws'),
        getDnsConsoleUrl: () => 'https://console.aws.amazon.com/route53/home',
    },
    [ZoneManager.BLUEHOST]: {
        name: 'Bluehost',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-bluehost'),
        getDnsConsoleUrl: () => 'https://my.bluehost.com/',
    },
    [ZoneManager.CLOUDFLARE]: {
        name: 'Cloudflare',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-cloudflare'),
        getDnsConsoleUrl: () => 'https://dash.cloudflare.com/?to=/:account/:zone/dns/records',
    },
    [ZoneManager.GANDI]: {
        name: 'Gandi',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-gandi'),
        getDnsConsoleUrl: () => 'https://admin.gandi.net/domain/',
    },
    [ZoneManager.GODADDY]: {
        name: 'GoDaddy',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-godaddy'),
        getDnsConsoleUrl: (domainName) =>
            `https://dcc.godaddy.com/control/${getEncodedRegistrableDomain(domainName)}/dns`,
    },
    [ZoneManager.HOSTPOINT]: {
        name: 'Hostpoint',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-hostpoint'),
        getDnsConsoleUrl: () => 'https://admin.hostpoint.ch/',
    },
    [ZoneManager.INFOMANIAK]: {
        name: 'Infomaniak',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-infomaniak'),
        getDnsConsoleUrl: () => 'https://manager.infomaniak.com/v3/ng/products/web/domains',
    },
    [ZoneManager.NAMECHEAP]: {
        name: 'Namecheap',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-namecheap'),
        getDnsConsoleUrl: (domainName) =>
            `https://ap.www.namecheap.com/Domains/DomainControlPanel/${getEncodedRegistrableDomain(domainName)}/advancedns`,
    },
    [ZoneManager.OVH]: {
        name: 'OVH',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-ovh'),
        getDnsConsoleUrl: (domainName) =>
            `https://www.ovh.com/manager/web/#/domain/${getEncodedRegistrableDomain(domainName)}/zone`,
    },
    [ZoneManager.PORKBUN]: {
        name: 'Porkbun',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-porkbun'),
        getDnsConsoleUrl: () => 'https://porkbun.com/account/domainsSpeedy',
    },
    [ZoneManager.SQUARESPACE]: {
        name: 'Squarespace',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-squarespace'),
        getDnsConsoleUrl: (domainName) =>
            `https://account.squarespace.com/domains/managed/${getEncodedRegistrableDomain(domainName)}`,
    },
    [ZoneManager.WIX]: {
        name: 'Wix',
        knowledgeBaseUrl: getKnowledgeBaseUrl('/custom-domain-wix'),
        getDnsConsoleUrl: () => 'https://manage.wix.com/account/domains',
    },
};

export const getZoneManagerDetails = (zoneManager: ZoneManager): ZoneManagerDetails => zoneManagerDetails[zoneManager];

export interface ZoneManagerOption {
    zoneManager: ZoneManager;
    name: string;
}

export const getZoneManagerOptions = (): ZoneManagerOption[] => {
    return Object.values(ZoneManager)
        .map((zoneManager) => {
            return { zoneManager, name: zoneManagerDetails[zoneManager].name };
        })
        .sort((a, b) => {
            return a.name.localeCompare(b.name);
        });
};
