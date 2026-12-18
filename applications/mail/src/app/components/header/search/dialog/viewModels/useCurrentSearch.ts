import { useMemo } from 'react';

import type { Location } from 'history';

import { useFolders, useLabels } from '@proton/mail/store/labels/hooks';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';

import type { SearchFolder, SearchLabelSource } from './searchDialogSources';
import type { SearchQuery } from './searchQuery';
import { getSearchQueryFromUrl } from './searchQuery';
import { createStoreSearchFolderSource } from './storeSearchFolderSource';

export interface CurrentSearch {
    query: SearchQuery;
    /** The folder of the query, All mail if it isn't one search can run in. */
    folder: SearchFolder;
}

/** The search of the results page the URL shows: the closed search box shows it, and search opens on it. */
export const useCurrentSearch = (location: Location): CurrentSearch | undefined => {
    const [folders] = useFolders();
    const [labels] = useLabels();
    const [mailSettings] = useMailSettings();

    return useMemo(() => {
        const labelSource: SearchLabelSource = {
            getLabels: () => {
                return (labels ?? []).map(({ ID, Name }) => {
                    return { id: ID, name: Name };
                });
            },
        };
        const query = getSearchQueryFromUrl(location, labelSource, new Date());
        if (!query) {
            return undefined;
        }
        const folderSource = createStoreSearchFolderSource(() => {
            return { folders, mailSettings };
        });
        return {
            query,
            folder: folderSource.getFolder(query.folderID) ?? folderSource.getStandardFolder('allMail'),
        };
    }, [location, folders, labels, mailSettings]);
};
