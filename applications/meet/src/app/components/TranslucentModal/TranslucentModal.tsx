import ModalTwo from '@proton/components/components/modalTwo/Modal';
import { MEET_APP_NAME } from '@proton/shared/lib/constants';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import brand from '@proton/styles/assets/img/meet/brand-dual-colors.svg';
import clsx from '@proton/utils/clsx';

import { CloseButton } from '../../atoms/CloseButton/CloseButton';

import './TranslucentModal.scss';

export const TranslucentModal = ({
    open,
    onClose,
    children,
    headerButtons,
}: {
    open: boolean;
    onClose: () => void;
    children: React.ReactNode;
    headerButtons?: React.ReactNode;
}) => (
    <ModalTwo open={open} onClose={onClose} rootClassName="translucent-modal" size="full" fullscreen>
        <div className="w-full meet-container-padding-x overflow-y-auto h-full flex flex-column relative">
            <div
                className={clsx(
                    'flex justify-space-between items-center pt-5 pb-5 sticky top-0 header-container',
                    isElectronApp && 'pt-10'
                )}
            >
                <div className="header-container-background" />
                <img src={brand} alt={MEET_APP_NAME} className="h-custom" style={{ '--h-custom': '2.5rem' }} />
                <div className="header-buttons-container flex gap-1">
                    {headerButtons}
                    <CloseButton onClose={onClose} variant="muted" />
                </div>
            </div>
            <div className="translucent-modal_container flex flex-1 flex-row items-center">
                <div className="flex flex-column flex-1 items-center py-6">{children}</div>
            </div>
        </div>
    </ModalTwo>
);
