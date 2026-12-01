import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { localeCode } from '@proton/shared/lib/i18n';

import { useWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { SpotlightLayout } from '../ParticipantsLayout/Layouts/shared/SpotlightLayout';

export const WhiteboardLayout = () => {
    const session = useWhiteboardSession();

    return (
        <SpotlightLayout ariaLabel={c('Label').t`Whiteboard`}>
            {session ? (
                <session.WhiteboardEditor sync={session.sync} theme="dark" langCode={localeCode} />
            ) : (
                <div className="h-full w-full flex items-center justify-center">
                    <CircleLoader size="large" />
                </div>
            )}
        </SpotlightLayout>
    );
};
