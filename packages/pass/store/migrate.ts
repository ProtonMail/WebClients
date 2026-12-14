import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { semver } from '@proton/utils/semver';

import { isB2BAdmin } from '../lib/organization/helpers';
import type { PassCryptoSnapshot, SerializedCryptoContext } from '../types/crypto/pass-crypto';
import { AutofillMode } from '../types/protobuf';
import type { MaybeNull } from '../types/utils';
import type { EncryptedPassCache } from '../types/worker/cache';
import { logId, logger } from '../utils/logger';
import { type XorObfuscation, obfuscate } from '../utils/obfuscate/xor';
import { objectFilter } from '../utils/object/filter';
import { objectMap } from '../utils/object/map';
import { migratePromptsLedger } from './notifications/prompts/migrate';
import { unwrapOptimisticState } from './optimistic/utils/transformers';
import type { FiltersState } from './reducers';
import { INITIAL_ORGANIZATION_BRANDING, INITIAL_ORGANIZATION_SETTINGS } from './reducers/organization';
import { INITIAL_HIGHSECURITY_SETTINGS } from './reducers/user';
import { selectAllLoginItems } from './selectors/items';
import { selectPassPlan, selectUser } from './selectors/user';
import type { State } from './types';

/** Ensures cache compatibility during rollbacks by ignoring cached state
 * if it was created by a newer app version than the one currently running.
 * This prevents potential data structure mismatches or incompatibilities
 * in the event of an application rollback. */
export const cacheGuard = (encryptedCache: Partial<EncryptedPassCache>, appVersion: string): Partial<EncryptedPassCache> => {
    const { version } = encryptedCache;
    if (version && semver(version) <= semver(appVersion)) return encryptedCache;
    return {};
};

export const migrate = (state: State, snapshot: SerializedCryptoContext<PassCryptoSnapshot>, versions: { from?: string; to: string }) => {
    const user = selectUser(state);
    const plan = selectPassPlan(state);
    /** All shares from crypto serialized context */
    const shares = Object.fromEntries(snapshot.shareManagers);

    /** Sanity migration :
     * Sanitize the item state to ensure we have no invalid item
     * data - FIXME: remove when pin-pointing the faulty partial
     * item update causing this edge-case error.
     * Also defaults `folderId` for items cached before folders shipped:
     * the vault root is `null` and an undefined value would match nothing. */
    state.items.byShareId = {
        ...state.items.byShareId,
        ...objectMap(unwrapOptimisticState(state.items.byShareId), (_, items) =>
            objectMap(
                objectFilter(items, (_, item) => item && ['itemId', 'shareId', 'data'].every((key) => key in item)),
                (_, item) => (item.folderId === undefined ? { ...item, folderId: null } : item)
            )
        ),
    };

    /** Migration for share visibility flag and expiration */
    for (const shareId in state.shares) {
        const share = state.shares[shareId];
        share.flags = 'flags' in share ? share.flags : 0;
        share.expireTime = 'expireTime' in share ? share.expireTime : null;
    }

    /** v1.13.0 migration */
    if ('organization' in state.user) {
        const organization = state.user.organization as MaybeNull<Organization>;
        delete state.user.organization;

        if (!state.organization) {
            state.organization = organization
                ? {
                      organization,
                      canUpdate: user ? isB2BAdmin(user, plan) : false,
                      settings: INITIAL_ORGANIZATION_SETTINGS,
                      branding: INITIAL_ORGANIZATION_BRANDING,
                  }
                : null;
        }
    }

    /** v1.17.2 migration */
    if (state.user.userSettings && !state.user.userSettings.HighSecurity) {
        state.user.userSettings.HighSecurity = INITIAL_HIGHSECURITY_SETTINGS;
    }

    /** v1.20.0 migration */
    selectAllLoginItems(state).forEach(({ data: { content: item } }) => {
        if ('username' in item) {
            item.itemEmail = item.username as XorObfuscation;
            item.itemUsername = obfuscate('');
            delete item.username;
        }

        /** v1.39.0 migration */
        if ('urls' in item) {
            const legacyUrls = Array.isArray(item.urls) ? (item.urls as string[]) : [];
            item.autofillUrls = item.autofillUrls?.length
                ? item.autofillUrls
                : legacyUrls.map((url) => ({ url, mode: AutofillMode.Default }));
            delete item.urls;
        }
    });

    /** v1.23.0 migration */
    if (!state.user.userData) {
        state.user.userData = {
            defaultShareId: null,
            aliasSyncEnabled: false,
            pendingAliasToSync: 0,
        };
    }

    /** v1.24.0 migration */
    if (!state.user.devices) state.user.devices = [];

    /** v1.25.1 migration */
    if ('popup' in state) {
        const filters = state.popup as FiltersState;
        delete state.popup;
        state.filters = filters;
    }

    /** Organization branding migration: cached states predating the organization
     * logo have no `branding` entry. It is re-hydrated on the next sync. */
    if (state.organization && !state.organization.branding) {
        state.organization.branding = INITIAL_ORGANIZATION_BRANDING;
    }

    /** v1.26.0 migration */
    if (state.alias.aliasDetails) {
        const legacy = Object.values(state.alias.aliasDetails).some(Array.isArray);
        if (legacy) state.alias.aliasDetails = {};
    }

    /** v1.46.0 migration */
    if (state.prompts) state.prompts = migratePromptsLedger(state.prompts);

    /** Clear request cache on update */
    if (!versions.from || semver(versions.from) < semver(versions.to)) state.request = {};

    for (const shareId in state.shares) {
        const share = state.shares[shareId];
        const match = shares[shareId]?.share;

        /** v1.28.0 migration */
        if ('invites' in share) delete share.invites;
        if ('newUserInvites' in share) delete share.newUserInvites;
        if ('members' in share) delete share.members;

        /** v1.34.x AddressID migration */
        if (!share.addressId && match) {
            logger.debug(`[Migration] Auto-hydrated addressID from crypto snapshot for share ${logId(shareId)}`);
            share.addressId = match.addressId;
        }

        /** v1.34.x permission migration */
        share.permission = match.permission ?? 0b1111111;
    }

    return state;
};
