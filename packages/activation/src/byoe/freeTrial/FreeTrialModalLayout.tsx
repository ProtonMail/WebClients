import type { ReactNode } from 'react';

import type { ModalProps } from '@proton/components/components/modalTwo/Modal';

import BYOEModalLayout from '../../components/Modals/BYOEModalLayout/BYOEModalLayout';

import './FreeTrialBYOEModal.scss';

interface Props extends Omit<ModalProps, 'children'> {
    /** Content of the left column: pill, title, form and actions. */
    left: ReactNode;
    /** Content of the right column, on the gradient panel. */
    right: ReactNode;
    /** Disables the close button, for example while something must not be interrupted. It stays visible so the modal keeps its size. */
    closeDisabled?: boolean;
}

/** Two columns modal shared by the free trial steps: content on the left, illustration on the gradient panel. */
export const FreeTrialModalLayout = (props: Props) => (
    <BYOEModalLayout
        {...props}
        layout="split"
        className="free-trial-byoe-modal"
        leftClassName="free-trial-byoe-main w-full mx-auto items-center justify-center px-6 md:px-8 lg:px-10 pt-16 md:pt-8 pb-8"
        rightClassName="flex flex-column items-center justify-center gap-3 px-6 md:px-8 py-8 md:py-12"
    />
);
