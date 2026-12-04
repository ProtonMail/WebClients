import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectIsGuestAdmin,
    selectIsLocalParticipantAdminOrHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { localeCode } from '@proton/shared/lib/i18n';

import { useWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { SpotlightLayout } from '../ParticipantsLayout/Layouts/shared/SpotlightLayout';

export const WhiteboardLayout = () => {
    const session = useWhiteboardSession();
    const isLocalParticipantAdminOrHost = useMeetSelector(selectIsLocalParticipantAdminOrHost);
    const isGuestAdmin = useMeetSelector(selectIsGuestAdmin);

    return (
        <SpotlightLayout ariaLabel={c('Label').t`Whiteboard`}>
            {session ? (
                <session.WhiteboardEditor
                    sync={session.sync}
                    theme="dark"
                    langCode={localeCode}
                    canResetCanvas={isLocalParticipantAdminOrHost || isGuestAdmin}
                />
            ) : (
                <div className="h-full w-full flex items-center justify-center">
                    <CircleLoader size="large" />
                </div>
            )}
        </SpotlightLayout>
    );
};
