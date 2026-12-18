import { createPortal } from 'react-dom';

import { LiveAnnouncerProvider } from '@proton/components/components/liveAnnouncer/LiveAnnouncerProvider';
import { ModalPositionsProvider } from '@proton/components/components/modalTwo/modalPositions';

import { PictureInPictureDocumentContext } from '../../contexts/PictureInPictureDocumentContext';
import { PictureInPictureWindow } from './PictureInPictureWindow';

export const PictureInPictureWindowRoot = ({ container }: { container: HTMLElement }) =>
    createPortal(
        <PictureInPictureDocumentContext.Provider value={container.ownerDocument}>
            <ModalPositionsProvider>
                <LiveAnnouncerProvider ownerDocument={container.ownerDocument}>
                    <PictureInPictureWindow />
                </LiveAnnouncerProvider>
            </ModalPositionsProvider>
        </PictureInPictureDocumentContext.Provider>,
        container
    );
