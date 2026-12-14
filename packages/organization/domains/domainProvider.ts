import type { ZoneManager } from '@proton/shared/lib/domains/zoneManagers';

export enum UnlistedDomainProvider {
    OTHER = 'other',
    UNKNOWN = 'unknown',
}

export type DomainProvider = ZoneManager | UnlistedDomainProvider;

export const getProviderZoneManager = (provider: DomainProvider): ZoneManager | undefined => {
    if (provider === UnlistedDomainProvider.OTHER || provider === UnlistedDomainProvider.UNKNOWN) {
        return undefined;
    }
    return provider;
};
