import type { Domain } from '../interfaces/Domain';
import { DKIM_STATE, DMARC_STATE, MX_STATE, SPF_STATE, VERIFY_STATE } from '../interfaces/Domain';
import { ZoneManager } from './zoneManagers';

export interface DnsProvider {
    Key: string;
    Name: string;
}

export interface DomainLookup {
    Verify: string[] | null;
    Mx: string[] | null;
    Spf: string[] | null;
    Dmarc: string[] | null;
    Dkim: Record<string, string[]> | null;
    Registrar: DnsProvider | null;
    ZoneManager: DnsProvider | null;
}

interface DomainStep<State, Found> {
    state: State;
    found: Found | null;
}

export interface DomainStepModel {
    verify: DomainStep<VERIFY_STATE, string[]>;
    mx: DomainStep<MX_STATE, string[]>;
    spf: DomainStep<SPF_STATE, string[]>;
    dkim: DomainStep<DKIM_STATE, Record<string, string[]>>;
    dmarc: DomainStep<DMARC_STATE, string[]>;
    registrar: DnsProvider | null;
    zoneManager: DnsProvider | null;
}

const AMAZON_PROVIDER_KEY = 'amazon';

export const getZoneManagerFromProviderKey = (key: string): ZoneManager | undefined => {
    if (key === AMAZON_PROVIDER_KEY) {
        return ZoneManager.AMAZON_ROUTE_53;
    }
    return Object.values(ZoneManager).find((zoneManager) => {
        return zoneManager === key;
    });
};

export const getDomainStepModel = (domain: Domain | undefined, lookup: DomainLookup | undefined): DomainStepModel => {
    return {
        verify: {
            state: domain?.VerifyState || VERIFY_STATE.VERIFY_STATE_DEFAULT,
            found: lookup?.Verify ?? null,
        },
        mx: {
            state: domain?.MxState || MX_STATE.MX_STATE_DEFAULT,
            found: lookup?.Mx ?? null,
        },
        spf: {
            state: domain?.SpfState || SPF_STATE.SPF_STATE_DEFAULT,
            found: lookup?.Spf ?? null,
        },
        dkim: {
            state: domain?.DKIM?.State || DKIM_STATE.DKIM_STATE_DEFAULT,
            found: lookup?.Dkim ?? null,
        },
        dmarc: {
            state: domain?.DmarcState || DMARC_STATE.DMARC_STATE_DEFAULT,
            found: lookup?.Dmarc ?? null,
        },
        registrar: lookup?.Registrar ?? null,
        zoneManager: lookup?.ZoneManager ?? null,
    };
};
