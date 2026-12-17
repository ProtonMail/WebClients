import { useLayoutEffect, useRef } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import useFocusTrap from '@proton/components/components/focus/useFocusTrap';

import { useRightPanel } from '../providers/RightPanelProvider';

import './RightDrawer.scss';

interface RightDrawerProps {
    className?: string;
    isFullscreen?: boolean;
}

/**
 * Responsive right panel that adapts to screen size:
 * - Large screens: Sits as a flex sibling and pushes main content left
 * - Small screens: Overlays content with backdrop (modal-like behavior)
 * Page-level components inject content via RightPanelSlot, which portals into the
 * content div registered here.
 */
export const RightDrawer = ({ className, isFullscreen }: RightDrawerProps) => {
    const { finishMotion, isOverlay, motion, registerContentEl, title, usesOverlayLayout } = useRightPanel();
    const contentRef = useRef<HTMLDivElement>(null);
    const drawerRef = useRef<HTMLElement | null>(null);
    const focusTrapProps = useFocusTrap({ active: isOverlay, disableRestoreByPointer: false, rootRef: drawerRef });

    // Register the content element in a layout effect instead of a ref callback.
    // Ref callbacks run during commit and can trigger provider setState while a
    // consumer such as ConversationComponent is still rendering.
    useLayoutEffect(() => {
        registerContentEl(contentRef.current);
        return () => registerContentEl(null);
    }, [registerContentEl]);

    return (
        <aside
            ref={(element) => {
                drawerRef.current = element;
                if (element) element.inert = motion === 'closing';
            }}
            {...focusTrapProps}
            role={isOverlay ? 'dialog' : undefined}
            aria-modal={isOverlay || undefined}
            aria-label={isOverlay ? (title ?? c('collider_2025:Title').t`Chat knowledge`) : undefined}
            onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) finishMotion();
            }}
            className={clsx(
                'right-drawer flex flex-column h-full overflow-hidden radius-16 lumo-bg-panel',
                isFullscreen && 'right-drawer--fullscreen',
                usesOverlayLayout && 'right-drawer--overlay',
                motion && `right-drawer--${motion}`,
                className
            )}
        >
            <div
                ref={contentRef}
                className="right-drawer-content flex flex-column flex-1 overflow-auto w-full min-w-0 max-w-full"
            />
        </aside>
    );
};
