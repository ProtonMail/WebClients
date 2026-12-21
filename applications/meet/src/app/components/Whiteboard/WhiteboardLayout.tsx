import { useState } from 'react';

import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectIsGuestAdmin,
    selectIsLocalParticipantAdminOrHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { MeetingSideBars, selectSideBarState, toggleSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import { localeCode } from '@proton/shared/lib/i18n';

import { useWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { SpotlightLayout } from '../ParticipantsLayout/Layouts/shared/SpotlightLayout';
import { ClearWhiteboardModal } from './ClearWhiteboardModal';

export const WhiteboardLayout = () => {
    const dispatch = useMeetDispatch();
    const session = useWhiteboardSession();
    const isLocalParticipantAdminOrHost = useMeetSelector(selectIsLocalParticipantAdminOrHost);
    const isGuestAdmin = useMeetSelector(selectIsGuestAdmin);
    const sideBarState = useMeetSelector(selectSideBarState);
    const [pendingClear, setPendingClear] = useState<(() => void) | null>(null);

    return (
        <SpotlightLayout ariaLabel={c('Label').t`Whiteboard`}>
            {session ? (
                <session.WhiteboardEditor
                    sync={session.sync}
                    theme="dark"
                    langCode={localeCode}
                    canResetCanvas={isLocalParticipantAdminOrHost || isGuestAdmin}
                    onRequestClear={(clear) => setPendingClear(() => clear)}
                    onOpenHelp={() => dispatch(toggleSideBarState(MeetingSideBars.WhiteboardShortcuts))}
                    isHelpOpen={sideBarState[MeetingSideBars.WhiteboardShortcuts]}
                />
            ) : (
                <div className="h-full w-full flex items-center justify-center">
                    <CircleLoader size="large" className="color-primary" />
                </div>
            )}
            {pendingClear && (
                <ClearWhiteboardModal
                    onClose={() => setPendingClear(null)}
                    onConfirm={() => {
                        pendingClear();
                        setPendingClear(null);
                    }}
                />
            )}
        </SpotlightLayout>
    );
};
