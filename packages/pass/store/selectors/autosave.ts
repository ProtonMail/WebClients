import { belongsToShares, hasUserIdentifier, isActive, matchesLoginPassword } from '../../lib/items/item.predicates';
import type { SelectAutosaveCandidatesOptions } from '../../lib/search/types';
import { searchItemsByDomain } from '../../lib/urls/search/match';
import { PassFeature } from '../../types/api/features';
import type { LoginItem } from '../../types/data/items';
import type { FormCredentials } from '../../types/worker/form';
import { and } from '../../utils/fp/predicates';
import { selectAllItems, selectAllLoginItems } from './items';
import { selectFeatureFlag } from './user';
import { createUncachedSelector } from './utils';

export const selectAutosaveCandidate = (options: SelectAutosaveCandidatesOptions) =>
    createUncachedSelector(
        [selectAllItems, () => options, selectFeatureFlag(PassFeature.PassAutofillUrlRegex)],
        (items, { userIdentifier, shareIds }, regexEnabled) => {
            /** `Never` rules only block autofill, autosave still needs these logins */
            const candidates = searchItemsByDomain(options.url, items, {
                shareIds,
                sortOn: 'lastUseTime',
                regexEnabled,
                includeBlocked: true,
            });
            if (!userIdentifier) return candidates;
            return candidates.filter(hasUserIdentifier(userIdentifier));
        }
    );

const byLastUse = (a: LoginItem, b: LoginItem) => (b.lastUseTime ?? b.revisionTime) - (a.lastUseTime ?? a.revisionTime);

/** Active logins with exactly these credentials, on any website, most recently used first */
export const selectLoginsWithCredentials = ({ userIdentifier, password, shareIds }: FormCredentials & { shareIds: string[] }) =>
    createUncachedSelector([selectAllLoginItems], (items) =>
        items
            .filter(and(isActive, belongsToShares(shareIds), matchesLoginPassword(password), hasUserIdentifier(userIdentifier)))
            .sort(byLastUse)
    );
