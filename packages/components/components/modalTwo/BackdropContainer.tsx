import { Backdrop } from '@proton/atoms/Modal/Backdrop';
import { useModalPositions } from '@proton/atoms/Modal/modalPositions';
import { Portal } from '@proton/atoms/Portal/Portal';

const BackdropContainer = () => {
    const [modalPositions] = useModalPositions();
    return (
        <Portal>
            <Backdrop entering={modalPositions.length >= 1} exiting={modalPositions.length === 0} />
        </Portal>
    );
};

export default BackdropContainer;
