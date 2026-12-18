import { useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';

import type { Location } from 'history';

import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { useFolders, useLabels } from '@proton/mail/store/labels/hooks';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';

import { useCategoriesView } from '../../../../categoryView/useCategoriesView';
import { SearchViewModel } from './SearchViewModel';
import { getFolderUrl, getSearchUrl } from './searchQuery';
import { createStoreSearchFolderSource } from './storeSearchFolderSource';
import { useCurrentSearch } from './useCurrentSearch';

interface Options {
    location: Location;
    loading: boolean;
    prepareSearch: () => void;
    onClosed: () => void;
    onCleared: () => void;
}

/**
 * Builds the header search's view model, with the adapters it reads the store and navigates through, and keeps the
 * search it shows in sync with the page. The adapters read the latest store values, and the latest callbacks run,
 * through a ref.
 */
export const useSearchViewModel = ({ location, loading, prepareSearch, onClosed, onCleared }: Options) => {
    const search = useCurrentSearch(location);
    const history = useHistory();
    const [folders] = useFolders();
    const [labels] = useLabels();
    const [mailSettings] = useMailSettings();
    const announce = useAnnounce();
    const { activeCategoriesTabs } = useCategoriesView();

    const latest = useRef({
        history,
        folders,
        labels,
        mailSettings,
        activeCategoriesTabs,
        announce,
        prepareSearch,
        onClosed,
        onCleared,
    });
    latest.current = {
        history,
        folders,
        labels,
        mailSettings,
        activeCategoriesTabs,
        announce,
        prepareSearch,
        onClosed,
        onCleared,
    };

    const [viewModel] = useState(() => {
        return new SearchViewModel({
            search,
            loading,
            folderSource: createStoreSearchFolderSource(() => {
                return latest.current;
            }),
            labelSource: {
                getLabels: () => {
                    return (latest.current.labels ?? []).map(({ ID, Name }) => {
                        return { id: ID, name: Name };
                    });
                },
            },
            categorySource: {
                getCategories: () => {
                    return latest.current.activeCategoriesTabs.map(({ id }) => {
                        return id;
                    });
                },
            },
            navigation: {
                showResults: (query) => {
                    latest.current.history.push(getSearchUrl(query, new Date()));
                },
                showFolder: (folderID) => {
                    latest.current.history.push(getFolderUrl(folderID));
                },
            },
            announcer: {
                announce: (message) => {
                    latest.current.announce(message);
                },
            },
            clock: {
                now: () => {
                    return new Date();
                },
            },
            prepareSearch: () => {
                latest.current.prepareSearch();
            },
            onClosed: () => {
                latest.current.onClosed();
            },
            onCleared: () => {
                latest.current.onCleared();
            },
        });
    });

    useEffect(() => {
        viewModel.setSearch(search);
    }, [viewModel, search]);

    useEffect(() => {
        viewModel.setLoading(loading);
    }, [viewModel, loading]);

    return viewModel;
};
