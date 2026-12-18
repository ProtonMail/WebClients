import { useCallback, useEffect, useRef, useState } from 'react';

import type { Location } from 'history';

import { useAddresses } from '@proton/account/addresses/hooks';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import { LiveAnnouncerProvider } from '@proton/components/components/liveAnnouncer/LiveAnnouncerProvider';
import TopNavbarListItemSearchButton from '@proton/components/components/topnavbar/TopNavbarListItemSearchButton';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { useSearchTelemetry } from '@proton/encrypted-search/useSearchTelemetry';
import useToggle from '@proton/hooks/useToggle';
import { ADVANCED_SEARCH_OVERLAY_CLOSE_EVENT } from '@proton/mail-composer/constants';
import { useClickMailContent } from '@proton/mail-composer/hooks/useClickMailContent';
import { useFolders, useLabels } from '@proton/mail/store/labels/hooks';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import { useFlag } from '@proton/unleash/useFlag';
import generateUID from '@proton/utils/generateUID';

import { useEncryptedSearchContext } from '../../../containers/EncryptedSearchProvider';
import { extractSearchParameters } from '../../../helpers/mailboxUrl';
import { useViewModel } from '../../../viewModel/useViewModel';
import AdvancedSearch from './AdvancedSearch';
import MailSearchInput from './MailSearchInput';
import SearchOverlay from './SearchOverlay';
import { SearchBox } from './dialog/SearchBox';
import { SearchDialog } from './dialog/SearchDialog';
import { useSearchViewModel } from './dialog/viewModels/useSearchViewModel';

import './Search.scss';

interface Props {
    location: Location;
    columnMode: boolean;
}

const MailSearchContent = ({ location, columnMode }: Props) => {
    const [uid] = useState(generateUID('advanced-search-overlay'));
    const { anchorRef, isOpen, open, close } = usePopperAnchor<HTMLInputElement>();
    const searchParams = extractSearchParameters(location);
    const [searchInputValue, setSearchInputValue] = useState(searchParams.keyword || '');
    const searchBoxRef = useRef<HTMLSpanElement>(null);
    const [, loadingLabels] = useLabels();
    const [, loadingFolders] = useFolders();
    const [, loadingAddresses] = useAddresses();
    const {
        esStatus,
        cacheIndexedDB,
        closeDropdown,
        esIndexingProgressState,
        endSearchSession,
        isContentSearchV2Active,
    } = useEncryptedSearchContext();
    const { dropdownOpened, esEnabled } = esStatus;

    // Sessions where content search v1 answers searches keep the advanced search form
    const isSearchDialogEnabled = useFlag('MailWebSearchDialog');
    const showSearchDialog = isSearchDialogEnabled && (isContentSearchV2Active || !esEnabled);

    // Show more from inside AdvancedSearch to persist the state when the overlay is closed
    const { state: showMore, toggle: toggleShowMore } = useToggle(false);

    const breakpoints = useActiveBreakpoint();

    const { sendClearSearchFieldsReport } = useSearchTelemetry();

    const loading = loadingLabels || loadingFolders || loadingAddresses;

    const search = useSearchViewModel({
        location,
        loading,
        prepareSearch: () => {
            void cacheIndexedDB();
        },
        onClosed: () => {
            closeDropdown();
        },
        onCleared: () => {
            endSearchSession('clearField');
            sendClearSearchFieldsReport(esEnabled);
        },
    });
    const { isOpen: isSearchOpen } = useViewModel(search);

    useEffect(() => {
        if (!isOpen) {
            closeDropdown();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-5BA92D
    }, [isOpen]);

    useEffect(() => {
        if (dropdownOpened) {
            if (showSearchDialog) {
                search.open();
            } else {
                open();
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-D67056
    }, [dropdownOpened]);

    useEffect(() => {
        setSearchInputValue(searchParams?.keyword || '');
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-A14646
    }, [location]);

    const closeSearch = useCallback(() => {
        close();
        search.close();
    }, [close, search]);

    useClickMailContent(() => {
        closeSearch();
    });

    const handleOpen = () => {
        if (showSearchDialog) {
            search.open();
            return;
        }

        if (isOpen) {
            return;
        }

        if (!loading) {
            anchorRef.current?.blur();
            void cacheIndexedDB();
            open();
        }
    };

    // Listen to close events from composer or iframes
    useEffect(() => {
        document.addEventListener('dropdownclose', closeSearch);
        document.addEventListener(ADVANCED_SEARCH_OVERLAY_CLOSE_EVENT, closeSearch);

        return () => {
            document.removeEventListener('dropdownclose', closeSearch);
            document.removeEventListener(ADVANCED_SEARCH_OVERLAY_CLOSE_EVENT, closeSearch);
        };
    }, [closeSearch]);

    const handleClearSearchField = () => {
        setSearchInputValue('');
        endSearchSession('clearField');
        sendClearSearchFieldsReport(esEnabled);
    };

    return (
        <>
            {breakpoints.viewportWidth['<=small'] || breakpoints.viewportWidth.medium ? (
                <div className="topnav-listItem flex shrink-0">
                    <TopNavbarListItemSearchButton onClick={handleOpen} />
                </div>
            ) : showSearchDialog ? (
                <SearchBox ref={searchBoxRef} viewModel={search} adaptWidth={columnMode} />
            ) : (
                <MailSearchInput
                    loading={loading}
                    ref={anchorRef}
                    value={searchInputValue}
                    onClearSearch={handleClearSearchField}
                    onOpen={handleOpen}
                    adaptWidth={columnMode}
                />
            )}
            {showSearchDialog ? (
                isSearchOpen && <SearchDialog viewModel={search} anchorRef={searchBoxRef} />
            ) : (
                <SearchOverlay id={uid} isOpen={isOpen} anchorRef={anchorRef} onClose={close}>
                    <AdvancedSearch
                        // We hide ES on mobile
                        showEncryptedSearch={!isMobile()}
                        onClose={close}
                        esIndexingProgressState={esIndexingProgressState}
                        showMore={showMore}
                        toggleShowMore={toggleShowMore}
                        searchInputValue={searchInputValue}
                    />
                </SearchOverlay>
            )}
        </>
    );
};

/** Search announces what it does through live regions, which exist before it announces anything. */
const MailSearch = (props: Props) => {
    return (
        <LiveAnnouncerProvider>
            <MailSearchContent {...props} />
        </LiveAnnouncerProvider>
    );
};

export default MailSearch;
