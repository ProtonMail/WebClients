import { useContext } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo, { ModalContext } from '@proton/components/components/modalTwo/Modal';
import { IcCross } from '@proton/icons/icons/IcCross';
import clsx from '@proton/utils/clsx';

import type { MeetButtonClass } from '../../types';

import './ConfirmationModal.scss';

interface ConfirmationModalProps {
    icon?: React.ReactNode;
    title: string | React.ReactNode;
    message?: string | React.ReactNode;
    primaryText: string;
    onPrimaryAction: () => void;
    primaryButtonClass?: MeetButtonClass;
    primaryLoading?: boolean;
    secondaryText?: string;
    onSecondaryAction?: () => void;
    secondaryButtonClass?: MeetButtonClass;
    onClose?: () => void;
    /** Escape still calls `onClose` when the close button is hidden. */
    showCloseButton?: boolean;
    /** `row` places the secondary action to the left of the primary one. */
    buttonsLayout?: 'column' | 'row';
    /** Rendered below the action buttons. */
    footer?: React.ReactNode;
    /** Forwarded to ModalTwo. See its `enableFocusTrap`. */
    enableFocusTrap?: boolean;
    /** The content grows past the modal's height and the modal scrolls, instead of long content running under the buttons. */
    growWithContent?: boolean;
}

// Rendered inside <ModalTwo> to read its generated `id` from context, wiring the title/message to
// the dialog's aria-labelledby/aria-describedby for a proper accessible name and description.
const ConfirmationModalContent = ({
    icon,
    title,
    message,
    primaryText,
    primaryButtonClass = 'primary',
    primaryLoading = false,
    onPrimaryAction,
    secondaryText,
    secondaryButtonClass = 'tertiary',
    onSecondaryAction,
    onClose,
    showCloseButton = true,
    buttonsLayout = 'column',
    footer,
    growWithContent = false,
}: ConfirmationModalProps) => {
    const { id } = useContext(ModalContext);
    const isRow = buttonsLayout === 'row';

    const primaryButton = (
        <Button
            className={clsx(
                'rounded-full text-semibold',
                isRow ? 'flex-1' : 'w-full',
                primaryButtonClass,
                primaryLoading && primaryButtonClass === 'danger' && 'confirmation-modal-danger-loading'
            )}
            onClick={onPrimaryAction}
            disabled={primaryLoading}
            loading={primaryLoading}
            size="large"
        >
            {primaryText}
        </Button>
    );

    const secondaryButton = onSecondaryAction && (
        <Button
            className={clsx('rounded-full text-semibold', isRow && 'flex-1', secondaryButtonClass)}
            onClick={onSecondaryAction}
            size="large"
        >
            {secondaryText || c('Action').t`Cancel`}
        </Button>
    );

    return (
        <>
            {onClose && showCloseButton && (
                <Button
                    onClick={onClose}
                    className="absolute top-custom right-custom rounded-full w-custom h-custom shrink-0 p-0 border-none"
                    style={{
                        '--top-custom': '1.5rem',
                        '--right-custom': '1.5rem',
                    }}
                    shape="ghost"
                    size="small"
                    aria-label={c('Action').t`Close`}
                >
                    <IcCross className="color-hint" size={5} aria-hidden="true" />
                </Button>
            )}
            <div
                className={clsx(
                    'flex flex-column flex-nowrap justify-end items-center gap-4 text-center',
                    growWithContent ? 'grow shrink-0' : 'h-full',
                    'p-6 pt-custom overflow-hidden min-h-custom'
                )}
                style={{
                    '--pt-custom': '3rem',
                    '--min-h-custom': '22rem',
                }}
            >
                {icon}
                <div id={id} className="text-3xl text-semibold">
                    {title}
                </div>
                {message && (
                    <div id={`${id}-description`} className="color-weak">
                        {message}
                    </div>
                )}

                <div className={clsx('w-full flex flex-nowrap gap-2 mt-4', isRow ? 'flex-row' : 'flex-column')}>
                    {isRow ? (
                        <>
                            {secondaryButton}
                            {primaryButton}
                        </>
                    ) : (
                        <>
                            {primaryButton}
                            {secondaryButton}
                        </>
                    )}
                </div>
                {footer}
            </div>
        </>
    );
};

export const ConfirmationModal = ({ onClose, enableFocusTrap, ...rest }: ConfirmationModalProps) => {
    return (
        <ModalTwo
            open={true}
            onClose={onClose}
            enableFocusTrap={enableFocusTrap}
            rootClassName="confirmation-modal"
            size="small"
            className="large-meet-radius border border-norm overflow-y-auto"
        >
            <ConfirmationModalContent onClose={onClose} {...rest} />
        </ModalTwo>
    );
};
