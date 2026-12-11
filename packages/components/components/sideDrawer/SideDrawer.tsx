import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef, ElementType } from 'react';

import clsx from '@proton/utils/clsx';

import type { ModalProps, ModalSize } from '../modalTwo/Modal';
import ModalTwo from '../modalTwo/Modal';
import ModalTwoContent from '../modalTwo/ModalContent';
import ModalTwoFooter from '../modalTwo/ModalFooter';
import ModalTwoHeader from '../modalTwo/ModalHeader';

import './SideDrawer.scss';

export type SideDrawerSlideFrom = 'up' | 'right' | 'down' | 'left';

export type SideDrawerRadius = 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | 'full';

export type SideDrawerProps<E extends ElementType = 'div'> = Omit<
    ModalProps<E>,
    'rootClassName' | 'className' | 'fullscreen' | 'fullscreenOnMobile' | 'size' | 'enableCloseWhenClickOutside'
> & {
    size?: Exclude<ModalSize, 'full'>;
    slideFrom?: SideDrawerSlideFrom;
    fullWidth?: boolean;
    fullHeight?: boolean;
    rounded?: SideDrawerRadius;
    closeOnBackdropClick?: boolean;
};

const SideDrawerRoot = <E extends ElementType = 'div'>({
    slideFrom = 'right',
    fullWidth,
    fullHeight,
    rounded,
    closeOnBackdropClick = true,
    onClose,
    onBackdropClick,
    ...rest
}: SideDrawerProps<E>) => (
    <ModalTwo
        rootClassName={clsx(
            'side-drawer',
            `side-drawer--${slideFrom}`,
            fullWidth && 'side-drawer--full-width',
            fullHeight && 'side-drawer--full-height',
            rounded && `side-drawer--rounded-${rounded}`
        )}
        onClose={onClose}
        onBackdropClick={() => {
            onBackdropClick?.();
            if (closeOnBackdropClick) {
                onClose?.();
            }
        }}
        {...rest}
    />
);

// ModalTwoHeader spreads `rest` after its own className, so a passed className would replace its layout classes
const SideDrawerHeader = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof ModalTwoHeader>>(
    ({ className, ...rest }, ref) => (
        <div ref={ref} className={className}>
            <ModalTwoHeader {...rest} />
        </div>
    )
);
SideDrawerHeader.displayName = 'SideDrawerHeader';

export const SideDrawer = Object.assign(SideDrawerRoot, {
    Header: SideDrawerHeader,
    Content: ModalTwoContent,
    Footer: ModalTwoFooter,
});
