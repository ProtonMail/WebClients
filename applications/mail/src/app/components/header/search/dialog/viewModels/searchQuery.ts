import type { Location } from 'history';

import { getHumanLabelID } from '@proton/mail/helpers/location';
import { changeSearchParams } from '@proton/shared/lib/helpers/url';
import { HUMAN_TO_LABEL_IDS } from '@proton/shared/lib/mail/constants';

import { isSearch } from '../../../../../helpers/elementSearch';
import { extractSearchParameters, getParamsFromPathname, keywordToString } from '../../../../../helpers/mailboxUrl';

/** What the search dialog searches for. Later filters add their own fields. */
export interface SearchQuery {
    folderID: string;
    keyword: string;
}

/**
 * The URL of the results page for a query. It starts from an empty hash, so nothing from the page the search was
 * opened on (sort, page, list filter, category) carries over into the new search.
 */
export const getSearchUrl = ({ folderID, keyword }: SearchQuery): string => {
    return changeSearchParams(`/${getHumanLabelID(folderID)}`, '', {
        keyword: keywordToString(keyword),
    });
};

/**
 * The query of the results page the URL shows, so search opens again on it, ready to refine. Undefined when the
 * page isn't a search.
 */
export const getSearchQueryFromUrl = (location: Location): SearchQuery | undefined => {
    const search = extractSearchParameters(location);
    if (!isSearch(search)) {
        return undefined;
    }
    const rawLabelID = getParamsFromPathname(location.pathname)?.params.labelID ?? '';
    return {
        folderID: HUMAN_TO_LABEL_IDS[rawLabelID] ?? rawLabelID,
        keyword: search.keyword ?? '',
    };
};
