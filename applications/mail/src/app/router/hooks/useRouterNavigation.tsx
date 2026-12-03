import { useCallback, useMemo } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { pageFromUrl, setPageInUrl, setParamsInLocation } from '../../helpers/mailboxUrl';

interface Props {
    labelID: string;
}

export const useRouterNavigation = ({ labelID }: Props) => {
    const location = useLocation();
    const history = useHistory();
    const { hash } = location;

    const page = useMemo(() => pageFromUrl({ hash }), [hash]);

    const handlePage = useCallback(
        (pageNumber: number) => {
            if (!Number.isInteger(pageNumber) || pageNumber < 0) {
                return;
            }
            history.push(setPageInUrl(history.location, pageNumber));
        },
        [history]
    );

    const handleBack = useCallback(() => {
        history.push(setParamsInLocation(history.location, { labelID }));
    }, [history, labelID]);

    return useMemo(() => ({ page, handlePage, handleBack }), [page, handlePage, handleBack]);
};
