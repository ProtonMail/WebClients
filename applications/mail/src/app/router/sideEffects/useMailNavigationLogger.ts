import { useEffect } from 'react';
import { useHistory } from 'react-router-dom';

import { logger } from '@protontech/logger';

import { changeSearchParams, getSearchParams } from '@proton/shared/lib/helpers/url';
import type { SearchParameters } from '@proton/shared/lib/mail/search';

// We want to readact all search params to avoid logging user-typed content.
// Knowing a search param is present will be enough for debugging purpose.
const IS_SENSITIVE_SEARCH_PARAM: Record<keyof SearchParameters, boolean> = {
    address: true,
    from: true,
    to: true,
    keyword: true,
    begin: true,
    end: true,
    wildcard: true,
    // Only ever 1, nothing the user typed
    attachments: false,
    unread: false,
    starred: false,
    // An ID
    label: false,
    category: false,
};
const SENSITIVE_SEARCH_PARAMS = Object.keys(IS_SENSITIVE_SEARCH_PARAM).filter((key) => {
    return IS_SENSITIVE_SEARCH_PARAM[key as keyof SearchParameters];
});

const redactSensitiveParams = (pathname: string, hash: string) => {
    const params = getSearchParams(hash);
    const redactedParams = Object.fromEntries(
        SENSITIVE_SEARCH_PARAMS.filter((key) => params[key] !== undefined).map((key) => [key, 'redacted'])
    );
    return changeSearchParams(pathname, hash, redactedParams);
};

export const useMailNavigationLogger = () => {
    const history = useHistory();

    useEffect(() => {
        const unlisten = history.listen((location) => {
            logger.log('Navigating to', redactSensitiveParams(location.pathname, location.hash));
        });
        return unlisten;
    }, [history]);
};
