import type { ReactNode } from 'react';

import ModalTwo, { type ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';

import './FreeTrialBYOEModal.scss';

interface Props extends ModalProps {
    /** Content of the left column: pill, title, form and actions. */
    left: ReactNode;
    /** Content of the right column, on the gradient panel. */
    right: ReactNode;
    /** Disables the close button, for example while something must not be interrupted. It stays visible so the modal keeps its size. */
    closeDisabled?: boolean;
}

/** Two columns modal shared by the free trial steps: content on the left, illustration on the gradient panel. */
export const FreeTrialModalLayout = ({ left, right, closeDisabled = false, ...rest }: Props) => (
    <ModalTwo size="large" fullscreenOnMobile {...rest} className="free-trial-byoe-modal">
        <ModalTwoHeader closeButtonProps={{ disabled: closeDisabled }} />
        <div className="m-8 mt-0 flex flex-column *:min-size-auto md:flex-row items-center flex-nowrap gap-7">
            <div className="flex flex-column flex-nowrap w-full lg:w-auto flex-1 gap-4 items-center">{left}</div>
            <div className="free-trial-byoe-aside flex flex-column items-center justify-center self-stretch gap-8 px-8 md:px-10 relative">
                {right}
            </div>
        </div>
    </ModalTwo>
);
