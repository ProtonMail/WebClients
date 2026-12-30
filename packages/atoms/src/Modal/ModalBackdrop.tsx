import { Portal } from '../Portal/Portal';
import { Backdrop } from './Backdrop';
import { useModalPositions } from './modalPositions';

export const ModalBackdrop = () => {
    const [modalPositions] = useModalPositions();
    return (
        <Portal>
            <Backdrop entering={modalPositions.length >= 1} exiting={modalPositions.length === 0} />
        </Portal>
    );
};
