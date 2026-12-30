import { createPortal } from 'react-dom';

import { ModalPositionsProvider } from '@proton/atoms/Modal/modalPositions';
import { LiveAnnouncerProvider } from '@proton/components/components/liveAnnouncer/LiveAnnouncerProvider';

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
