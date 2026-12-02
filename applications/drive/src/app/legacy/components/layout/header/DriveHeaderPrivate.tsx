import type { ReactNode } from 'react';

import { c } from 'ttag';

import TopNavbarListItem from '@proton/components/components/topnavbar/TopNavbarListItem';
import PrivateHeader from '@proton/components/containers/heading/PrivateHeader';
import UserDropdown from '@proton/components/containers/heading/UserDropdown';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { useOfferNavbarEntry } from '@proton/offers-delivery/components/useOfferNavbarEntry';
import TopNavbarUpsell from '@proton/offers/topnavbar/TopNavbarUpsell';
import { APPS } from '@proton/shared/lib/constants';

import { SearchField } from '../../../../sections/search/searchField';
import isSearchFeatureEnabled from '../../../../utils/isSearchFeatureEnabled';
import { DownloadAppButton } from './DownloadAppButton';
import { SuggestBusinessButton } from './SuggestBusinessButton';

interface Props {
    isHeaderExpanded: boolean;
    toggleHeaderExpanded: () => void;
    searchBox?: ReactNode;
    title?: string;
    settingsButton?: ReactNode;
    upsellButton?: ReactNode;
}

const OptionalSearchField = () => {
    const isSearchSupported = isSearchFeatureEnabled();

    if (!isSearchSupported) {
        return null;
    }

    return <SearchField />;
};

export const DriveHeaderPrivate = ({
    isHeaderExpanded,
    toggleHeaderExpanded,
    title = c('Title').t`Drive`,
    settingsButton,
}: Props) => {
    const { viewportWidth } = useActiveBreakpoint();
    const offerEntry = useOfferNavbarEntry();
    const offerNavbarItem = offerEntry.button && (
        <TopNavbarListItem collapsedOnDesktop={false} noShrink>
            {offerEntry.button}
        </TopNavbarListItem>
    );
    const suggestBusinessButton = SuggestBusinessButton();

    return (
        <>
            <PrivateHeader
                userDropdown={<UserDropdown app={APPS.PROTONDRIVE} />}
                title={title}
                expanded={isHeaderExpanded}
                onToggleExpand={toggleHeaderExpanded}
                isSmallViewport={viewportWidth['<=small']}
                actionArea={<OptionalSearchField />}
                settingsButton={settingsButton}
                upsellButton={offerNavbarItem ?? suggestBusinessButton ?? <TopNavbarUpsell app={APPS.PROTONDRIVE} />}
                downloadAppButton={<DownloadAppButton />}
            />
            {offerEntry.modal}
        </>
    );
};
