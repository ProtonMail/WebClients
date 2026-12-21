import { createSelector } from '@reduxjs/toolkit';

import {
    belongsToShares,
    hasAnyExclusion,
    isActive,
    isActiveMonitored,
    isEligibleForMonitorCheck,
    isExcluded,
} from '../../lib/items/item.predicates';
import { getItemKey, intoSelectedItem } from '../../lib/items/item.utils';
import { getDuplicatePasswords } from '../../lib/monitor/monitor.utils';
import type { MonitorDomain, MonitorScope } from '../../lib/monitor/types';
import { AddressType, MonitorCheckType } from '../../lib/monitor/types';
import { PassFeature } from '../../types/api/features';
import type { ItemRevision } from '../../types/data/items';
import type { Maybe, MaybeNull } from '../../types/utils';
import { first } from '../../utils/array/first';
import { and } from '../../utils/fp/predicates';
import type { State } from '../types';
import { selectAllLoginItems, selectVisibleLoginItems } from './items';
import { createDedupeFilterSelector } from './shares';
import { selectFeatureFlag } from './user';

export const selectMonitorState = (state: State) => state.monitor;
export const selectMonitorSettings = ({ user }: State) => user.monitor;
export const selectCanCheckCompromisedPasswords = ({ user }: State) => user.plan?.MonitorCompromisedPasswords ?? false;
export const selectCanUseDarkWebMonitoring = ({ user }: State) => user.plan?.MonitorDarkWeb ?? false;
export const selectCanCheckReusedPasswords = ({ user }: State) => user.plan?.MonitorReusedPasswords ?? false;
export const selectCanCheckInactive2FAs = ({ user }: State) => user.plan?.MonitorInactive2FA ?? false;
export const selectTotalBreaches = (state: State) => state.monitor?.total;
export const selectHasCustomDomains = (state: State) => state.monitor?.customDomains;
export const selectCustomBreaches = (state: State) => state.monitor?.custom;
export const selectProtonBreaches = (state: State) => state.monitor?.proton;
export const selectMonitorPreview = (state: State): Maybe<MonitorDomain> => first(state.monitor?.preview ?? []);

const selectDedupedLoginItems = createDedupeFilterSelector(selectAllLoginItems);

const selectLoginsInScope = ({ shareIds, includeHidden }: MonitorScope = {}) =>
    createSelector(includeHidden ? selectDedupedLoginItems : selectVisibleLoginItems, (items) => items.filter(belongsToShares(shareIds)));

export const selectMonitoredLogins = (scope?: MonitorScope) =>
    createSelector(selectLoginsInScope(scope), (items) => items.filter(isActiveMonitored));

export const selectLoginsEligibleForMonitorCheck = (checkType: MonitorCheckType, scope?: MonitorScope) =>
    createSelector(
        [selectLoginsInScope(scope), selectFeatureFlag(PassFeature.PassMonitorPerCheckExclusion)],
        (items, perCheckExclusionEnabled) =>
            items.filter(perCheckExclusionEnabled ? isEligibleForMonitorCheck(checkType) : isActiveMonitored)
    );

export const selectDuplicatePasswords = (scope?: MonitorScope) =>
    createSelector(selectLoginsEligibleForMonitorCheck(MonitorCheckType.REUSED, scope), getDuplicatePasswords);

export const selectCompromisedPasswordsCache = (state: State) => state.compromisedPasswords.items;
export const selectLastSyncedChange = (state: State) => state.compromisedPasswords.lastSyncedChange;
export const selectCompromisedPasswordsProgress = (state: State) => state.compromisedPasswords.progress;

const isCompromisedInCache = (cache: ReturnType<typeof selectCompromisedPasswordsCache>, item: ItemRevision) => {
    const entry = cache[getItemKey(item)];
    return entry?.revision === item.revision && entry.compromised;
};

export const selectCompromisedPasswords = (scope?: MonitorScope) =>
    createSelector(
        [selectLoginsEligibleForMonitorCheck(MonitorCheckType.COMPROMISED, scope), selectCompromisedPasswordsCache],
        (items, cache) =>
            items.filter((item) => item.data.content.password.v.length && isCompromisedInCache(cache, item)).map(intoSelectedItem)
    );

/** Resolves to `null` until the compromised-passwords check is both
 * feature-flagged on and has synced at least once : distinguishes
 * "not available" from "available, 0 compromised passwords found". */
export const selectCompromisedPasswordsReportCount = (scope?: MonitorScope) =>
    createSelector(
        [selectFeatureFlag(PassFeature.PassCompromisedPasswords), selectLastSyncedChange, selectCompromisedPasswords(scope)],
        (enabled, lastSyncedChange, compromised): MaybeNull<number> => (enabled && lastSyncedChange > 0 ? compromised.length : null)
    );

const selectIsItemCompromisedEligible = (revision: ItemRevision) =>
    createSelector(
        [selectFeatureFlag(PassFeature.PassMonitorPerCheckExclusion), (_state: State) => revision],
        (perCheckExclusionEnabled, item) => {
            if (item.data.type !== 'login') return false;
            if (!item.data.content.password.v.length) return false;

            return perCheckExclusionEnabled ? isEligibleForMonitorCheck(MonitorCheckType.COMPROMISED)(item) : isActiveMonitored(item);
        }
    );

export const selectIsItemCompromisedCacheStale = (revision: ItemRevision) =>
    createSelector(
        [selectCompromisedPasswordsCache, selectIsItemCompromisedEligible(revision), (_state: State) => revision],
        (cache, eligible, item) => {
            if (!eligible) return false;

            const entry = cache[getItemKey(item)];
            return entry?.revision !== item.revision;
        }
    );

export const selectIsItemCompromisedFromCache = (revision: ItemRevision) =>
    createSelector(
        [selectCompromisedPasswordsCache, selectIsItemCompromisedEligible(revision), (_state: State) => revision],
        (cache, eligible, item) => eligible && isCompromisedInCache(cache, item)
    );

export const selectExcludedItems = (scope?: MonitorScope) =>
    createSelector(
        [selectLoginsInScope(scope), selectFeatureFlag(PassFeature.PassMonitorPerCheckExclusion)],
        (items, perCheckExclusionEnabled) =>
            items.filter(perCheckExclusionEnabled ? and(isActive, hasAnyExclusion) : isExcluded).map(intoSelectedItem)
    );

export const selectMonitorSettingByType = (type: AddressType) =>
    createSelector(selectMonitorSettings, (settings) => {
        if (!settings) return false;
        switch (type) {
            case AddressType.ALIAS:
                return settings.Aliases;
            case AddressType.PROTON:
                return settings.ProtonAddress;
            default:
                return true;
        }
    });
