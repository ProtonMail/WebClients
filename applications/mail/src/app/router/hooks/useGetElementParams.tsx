import { useLocation } from 'react-router-dom';

import { useLabels } from '@proton/mail/store/labels/hooks';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { MAIL_PAGE_SIZE } from '@proton/shared/lib/mail/mailSettings';
import type { SearchParameters } from '@proton/shared/lib/mail/search';

import { withoutUnknownLabel } from '../../helpers/elementSearch';
import { convertCustomViewLabelsToAlmostAllMail } from '../../helpers/labels';
import { extractSearchParameters, pageFromUrl } from '../../helpers/mailboxUrl';
import { useDeepMemo } from '../../hooks/useDeepMemo';
import { selectParams } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import type { RouterNavigation } from '../interface';

interface Props {
    navigation: RouterNavigation;
}

export const useGetElementParams = ({ navigation }: Props) => {
    const location = useLocation();
    const [mailSettings] = useMailSettings();
    const [labels = []] = useLabels();
    const { labelID, sort, filter, conversationMode } = useMailSelector(selectParams);

    const searchParameters = useDeepMemo<SearchParameters>(() => {
        return withoutUnknownLabel(
            extractSearchParameters(location),
            labels.map(({ ID }) => ID)
        );
    }, [location, labels]);

    return {
        conversationMode,
        labelID: convertCustomViewLabelsToAlmostAllMail(labelID),
        page: pageFromUrl(location),
        pageSize: mailSettings.PageSize || MAIL_PAGE_SIZE.FIFTY,
        sort: sort,
        filter: filter,
        search: searchParameters,
        onPage: navigation.handlePage,
        mailSettings: mailSettings,
    };
};
