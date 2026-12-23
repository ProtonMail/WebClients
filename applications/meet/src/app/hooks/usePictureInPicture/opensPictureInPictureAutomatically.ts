import type { AutomaticPictureInPicture } from '@proton/meet/store/slices/settings';
import type { PictureInPictureTrigger } from '@proton/meet/telemetry/events';

import type { ScreenShareSurface } from '../../utils/getLocalScreenShareSurface';
import { AUTOMATIC_PICTURE_IN_PICTURE_TRIGGERS } from './automaticPictureInPictureTriggers';

export type AutomaticPictureInPictureTrigger = Extract<
    PictureInPictureTrigger,
    'screen_share_start' | 'browser_media_control' | 'window_blur'
>;

export const opensPictureInPictureAutomatically = ({
    setting,
    trigger,
    isDocumentPictureInPicture,
    isAnyoneSharing,
    localScreenShareSurface,
}: {
    setting: AutomaticPictureInPicture;
    trigger: AutomaticPictureInPictureTrigger;
    isDocumentPictureInPicture: boolean;
    isAnyoneSharing: boolean;
    localScreenShareSurface: ScreenShareSurface | undefined;
}) => {
    const { onScreenShare, onTabSwitch } = AUTOMATIC_PICTURE_IN_PICTURE_TRIGGERS[setting];

    if (isDocumentPictureInPicture) {
        const opensOnEveryTabSwitch = trigger === 'browser_media_control' && onTabSwitch === 'always';
        const opensWhileYouShareWindowOrScreen = onScreenShare && localScreenShareSurface === 'windowOrScreen';

        return opensOnEveryTabSwitch || opensWhileYouShareWindowOrScreen;
    }

    switch (trigger) {
        case 'screen_share_start':
            return onScreenShare;
        case 'browser_media_control':
            return onTabSwitch === 'always' || (onTabSwitch === 'whileSharing' && isAnyoneSharing);
        case 'window_blur':
            return onScreenShare && isAnyoneSharing;
    }
};
