import type { AutomaticPictureInPicture } from '@proton/meet/store/slices/settings';

interface AutomaticPictureInPictureTriggers {
    onScreenShare: boolean;
    onTabSwitch: 'always' | 'whileSharing' | 'never';
}

export const AUTOMATIC_PICTURE_IN_PICTURE_TRIGGERS: Record<
    AutomaticPictureInPicture,
    AutomaticPictureInPictureTriggers
> = {
    never: { onScreenShare: false, onTabSwitch: 'never' },
    tabSwitch: { onScreenShare: false, onTabSwitch: 'always' },
    screenShare: { onScreenShare: true, onTabSwitch: 'whileSharing' },
    always: { onScreenShare: true, onTabSwitch: 'always' },
};
