import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { inertProps } from '@proton/atoms/helpers/inertProps';
import { IcChevronsLeft } from '@proton/icons/icons/IcChevronsLeft';
import { IcChevronsRight } from '@proton/icons/icons/IcChevronsRight';
import { PARTICIPANTS_SIDE_BAR_PAGE_SIZE } from '@proton/meet/constants';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectParticipantSideBarOpen,
    selectShowsScreenShareInSidebar,
    selectSwitchTileSource,
    toggleParticipantSideBar,
} from '@proton/meet/store/slices/layoutSlice';
import {
    selectPage,
    selectSidebarPageCount,
    setPage as setPageAction,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { Pagination } from '../../../../../atoms/Pagination/Pagination';
import { useSidebarPagedParticipants } from '../../../../../contexts/ParticipantsProvider/SortedParticipantsProvider';
import { ParticipantTile } from '../ParticipantTile/ParticipantTile';
import { ScreenShareTile } from '../ScreenShareTile';
import { WhiteboardSwitchTile } from '../WhiteboardSwitchTile/WhiteboardSwitchTile';
import { useTileRovingFocus } from '../useTileRovingFocus';

import './ParticipantSidebar.scss';

export const ParticipantSidebar = () => {
    const dispatch = useMeetDispatch();
    const infiniteMirrorFix = useFlag('MeetInfiniteMirrorFix');

    const page = useMeetSelector(selectPage);
    const pageCount = useMeetSelector(selectSidebarPageCount);
    const participantSideBarOpen = useMeetSelector(selectParticipantSideBarOpen);
    const showsScreenShareInSidebar = useMeetSelector(selectShowsScreenShareInSidebar);
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);
    const switchTileSource = useMeetSelector(selectSwitchTileSource);
    const hasPreviewControls = infiniteMirrorFix && showsScreenShareInSidebar && isLocalScreenShare;

    const sidebarParticipants = useSidebarPagedParticipants();

    const tileRovingFocusProps = useTileRovingFocus();

    const setPage = (page: number) => dispatch(setPageAction(page));

    const toggleLabel = participantSideBarOpen ? c('Action').t`Hide participants` : c('Action').t`Show participants`;
    const ToggleIcon = participantSideBarOpen ? IcChevronsRight : IcChevronsLeft;

    if (sidebarParticipants.length === 0 && !showsScreenShareInSidebar && !switchTileSource) {
        return null;
    }

    return (
        <div className="participant-sidebar relative" style={{ '--items-per-page': PARTICIPANTS_SIDE_BAR_PAGE_SIZE }}>
            <Tooltip
                title={toggleLabel}
                originalPlacement="left"
                tooltipClassName="meet-tooltip bg-strong color-norm"
                tooltipStyle={{ '--meet-tooltip-bg': 'var(--background-strong)' }}
                openDelay={750}
                closeDelay={0}
                focusVisibleOnly
                describeChild={false}
            >
                <Button
                    className="participant-sidebar__toggle p-0 flex items-center justify-center"
                    onClick={() => dispatch(toggleParticipantSideBar())}
                    aria-label={toggleLabel}
                >
                    <ToggleIcon size={4} />
                </Button>
            </Tooltip>
            <div
                aria-label={c('Accessibility').t`Participants`}
                aria-orientation="vertical"
                className={clsx('participant-sidebar__list hide-scrollbar', !participantSideBarOpen && 'inactive')}
                role="toolbar"
                {...inertProps(!participantSideBarOpen)}
                {...tileRovingFocusProps}
            >
                {pageCount > 1 && (
                    <div
                        className={clsx(
                            'participant-sidebar__pagination-container flex justify-center items-center w-full z-up',
                            hasPreviewControls ? 'shrink-0' : 'absolute',
                            !participantSideBarOpen && 'inactive'
                        )}
                    >
                        <Pagination totalPages={pageCount} currentPage={page} onPageChange={setPage} />
                    </div>
                )}
                {participantSideBarOpen && (
                    <>
                        {switchTileSource && (
                            <div className="participant-sidebar__list__item">
                                <WhiteboardSwitchTile source={switchTileSource} />
                            </div>
                        )}
                        {showsScreenShareInSidebar && (
                            <div className="participant-sidebar__list__item">
                                <ScreenShareTile />
                            </div>
                        )}
                        {sidebarParticipants.map((participant) => (
                            <div key={participant.identity} className="participant-sidebar__list__item">
                                <ParticipantTile participant={participant} viewSize="xsmall" />
                            </div>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
};
