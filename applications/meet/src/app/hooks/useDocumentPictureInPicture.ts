import { isMobile } from '@proton/shared/lib/helpers/browser';
import { useFlag } from '@proton/unleash/useFlag';

export const useDocumentPictureInPicture = () => {
    const isDocumentPictureInPictureEnabled = useFlag('MeetDocumentPictureInPicture');

    return isDocumentPictureInPictureEnabled && !isMobile() ? window.documentPictureInPicture : undefined;
};
