import type { KeyboardEvent } from 'react';
import { useEffect, useRef } from 'react';

import useFocusTrap from '@proton/components/components/focus/useFocusTrap';
import clsx from '@proton/utils/clsx';

import { focusMeetingControlsToolbar } from '../../utils/focusMeetingControlsToolbar';
import { isImeComposing } from '../../utils/isImeComposing';
import { CloseButton } from '../CloseButton/CloseButton';

import './SideBar.scss';

interface SideBarProps {
    children: React.ReactNode;
    onClose: () => void;
    'aria-label': string;
    header?: React.ReactNode;
    headerActions?: React.ReactNode;
    absoluteHeader?: boolean;
    isScrolled?: boolean;
    paddingClassName?: string;
    paddingHeaderClassName?: string;
    trapFocus?: boolean;
}

export const SideBar = ({
    children,
    onClose,
    'aria-label': ariaLabel,
    header,
    headerActions,
    absoluteHeader = false,
    isScrolled = false,
    paddingClassName = 'px-6 pt-6 pb-4',
    paddingHeaderClassName = '',
    trapFocus = true,
}: SideBarProps) => {
    const asideRef = useRef<HTMLDivElement>(null);
    const headerRef = useRef<HTMLDivElement>(null);

    // Restore focus to the opener on close, even when closed via a pointer click.
    const focusTrapProps = useFocusTrap({
        rootRef: asideRef,
        active: trapFocus,
        disableRestoreByPointer: false,
        allowFocusOutside: true,
    });

    // Declared after the trap so this cleanup runs after its restore: when the opener is gone,
    // focus would otherwise be left on the body.
    useEffect(() => {
        const ownerDocument = asideRef.current?.ownerDocument ?? document;
        return () => {
            if (ownerDocument.activeElement && ownerDocument.activeElement !== ownerDocument.body) {
                return;
            }
            focusMeetingControlsToolbar(ownerDocument);
        };
    }, []);

    // React events bubble through portals: Escape in content the panel renders into a portal must not close it.
    const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (
            event.key !== 'Escape' ||
            isImeComposing(event) ||
            event.defaultPrevented ||
            !event.currentTarget.contains(event.target as Node)
        ) {
            return;
        }
        event.preventDefault();
        onClose();
    };

    // Publish the header's offset below the content top and the aside's end paddings for side-bar-scroll-area.
    useEffect(() => {
        const headerEl = headerRef.current;
        const asideEl = asideRef.current;
        if (!headerEl || !asideEl) {
            return;
        }

        const updateHeaderOffset = () => {
            const asideStyle = getComputedStyle(asideEl);
            const borderTop = parseFloat(asideStyle.borderTopWidth) || 0;
            const paddingTop = parseFloat(asideStyle.paddingTop) || 0;
            const contentTop = asideEl.getBoundingClientRect().top + borderTop + paddingTop;
            const offset = Math.max(0, headerEl.getBoundingClientRect().bottom - contentTop);
            asideEl.style.setProperty('--side-bar-header-height', `${offset}px`);
            asideEl.style.setProperty('--side-bar-padding-inline-end', asideStyle.paddingInlineEnd);
            asideEl.style.setProperty('--side-bar-padding-block-end', asideStyle.paddingBlockEnd);
        };

        updateHeaderOffset();

        const observer = new ResizeObserver(updateHeaderOffset);
        observer.observe(headerEl);
        observer.observe(asideEl);

        return () => observer.disconnect();
    }, []);

    return (
        // Escape bubbling from any control in the panel closes it; the aside itself is not a control.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <aside
            ref={asideRef}
            aria-label={ariaLabel}
            className={clsx(
                'meet-side-bar border border-norm flex flex-nowrap flex-column h-full w-full large-meet-radius relative max-w-full z-1',
                paddingClassName
            )}
            {...focusTrapProps}
            onKeyDown={handleKeyDown}
        >
            <div
                ref={headerRef}
                className={clsx(
                    'side-bar-header-wrapper flex items-center justify-space-between w-full flex-nowrap',
                    absoluteHeader && 'absolute top-0 left-0 px-6 pt-6 side-bar-transparent-header',
                    isScrolled && 'scrolled',
                    !!header && 'pb-4',
                    paddingHeaderClassName
                )}
            >
                {header}

                <div
                    className={clsx(
                        header ? '' : 'ml-auto',
                        'shrink-0',
                        !!headerActions && 'flex flex-nowrap items-center gap-1'
                    )}
                >
                    {headerActions}
                    <CloseButton onClose={onClose} className="settings-button settings-button-icon" iconSize={5} />
                </div>
            </div>

            {children}
        </aside>
    );
};
