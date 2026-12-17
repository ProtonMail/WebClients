import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import { useHistory, useLocation, useRouteMatch } from 'react-router-dom';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';

import type { LumoLocationState } from '../entrypoint/lumoRoutes';
import { useLumoSelector } from '../redux/hooks';
import { selectSpaceByIdOptional } from '../redux/selectors';
import { SpaceType } from '../types';

export interface RightPanelOptions {
    animate?: boolean;
}

type DrawerMotion = 'opening' | 'closing';

const RIGHT_PANEL_OVERLAY_QUERY = '(max-width: 70rem)';

interface RightPanelContextValue {
    motion: DrawerMotion | null;
    finishMotion: () => void;
    isOpen: boolean;
    usesOverlayLayout: boolean;
    isOverlay: boolean;
    toggle: () => void;
    open: (options?: RightPanelOptions) => void;
    close: (options?: RightPanelOptions) => void;
    closeOnItemClick: () => void;
    contentEl: HTMLElement | null;
    registerContentEl: (el: HTMLElement | null) => void;
    title: string | null;
    actionButton: ReactNode | null;
    setHeaderContent: (title: string | null, actionButton?: ReactNode | null) => void;
}

const RightPanelContext = createContext<RightPanelContextValue | null>(null);

export const RightPanelProvider = ({ children }: { children: ReactNode }) => {
    const history = useHistory<LumoLocationState>();
    const location = useLocation<LumoLocationState>();
    const projectMatch = useRouteMatch<{ projectId: string }>('/projects/:projectId');
    const project = useLumoSelector(selectSpaceByIdOptional(projectMatch?.params.projectId));
    const [contentEl, setContentEl] = useState<HTMLElement | null>(null);
    const [title, setTitle] = useState<string | null>(null);
    const [actionButton, setActionButton] = useState<ReactNode | null>(null);
    const [dismissedOverlayLocation, setDismissedOverlayLocation] = useState<typeof location | null>(null);
    const [usesOverlayLayout, setUsesOverlayLayout] = useState(
        () => window.matchMedia(RIGHT_PANEL_OVERLAY_QUERY).matches
    );
    const reducedMotion = useReducedMotion();
    const [transition, setTransition] = useState<{ location: typeof location; phase: DrawerMotion } | null>(null);
    const finishMotion = useCallback(() => setTransition(null), []);
    const previousLayout = useRef({ usesOverlayLayout, location });

    const isProject = projectMatch !== null && project?.spaceType === SpaceType.Project;
    const defaultOpen = isProject && !usesOverlayLayout;
    const canOpen = !projectMatch || isProject;
    const isOpen = canOpen && dismissedOverlayLocation !== location && (location.state?.rightPanelOpen ?? defaultOpen);

    const motion = transition?.location === location && canOpen && !reducedMotion ? transition.phase : null;

    const updateOpen = useCallback(
        (open: boolean | undefined, { animate = false }: RightPanelOptions = {}) => {
            if (!canOpen) {
                return;
            }
            const currentLocation = history.location;
            const currentOpen =
                dismissedOverlayLocation !== currentLocation && (currentLocation.state?.rightPanelOpen ?? defaultOpen);
            const nextOpen = open ?? !currentOpen;
            if (nextOpen !== currentOpen) {
                history.replace({ ...currentLocation, state: { ...currentLocation.state, rightPanelOpen: nextOpen } });
                setTransition(
                    animate && !reducedMotion
                        ? { location: history.location, phase: nextOpen ? 'opening' : 'closing' }
                        : null
                );
            }
        },
        [reducedMotion, canOpen, defaultOpen, dismissedOverlayLocation, history]
    );

    const toggle = useCallback(() => updateOpen(undefined, { animate: true }), [updateOpen]);
    const open = useCallback((options?: RightPanelOptions) => updateOpen(true, options), [updateOpen]);
    const close = useCallback((options?: RightPanelOptions) => updateOpen(false, options), [updateOpen]);
    const registerContentEl = useCallback((el: HTMLElement | null) => setContentEl(el), []);

    const setHeaderContent = useCallback((newTitle: string | null, newActionButton?: ReactNode | null) => {
        setTitle(newTitle);
        setActionButton(newActionButton || null);
    }, []);

    const closeOnItemClick = useCallback(() => {
        if (!usesOverlayLayout) {
            return;
        }
        close();
    }, [close, usesOverlayLayout]);

    useLayoutEffect(() => {
        const query = window.matchMedia(RIGHT_PANEL_OVERLAY_QUERY);
        const update = () => setUsesOverlayLayout(query.matches);
        query.addEventListener('change', update);
        update();
        return () => query.removeEventListener('change', update);
    }, []);

    useLayoutEffect(() => {
        const previous = previousLayout.current;
        previousLayout.current = { usesOverlayLayout, location };
        if (previous.usesOverlayLayout !== usesOverlayLayout) {
            finishMotion();
        }
        const enteredOverlayLayout = usesOverlayLayout && !previous.usesOverlayLayout && previous.location === location;
        setDismissedOverlayLocation(enteredOverlayLayout ? location : null);
    }, [finishMotion, location, usesOverlayLayout]);

    useLayoutEffect(() => {
        if (!motion) {
            finishMotion();
        }
    }, [location, motion, finishMotion]);

    const isOverlay = usesOverlayLayout && isOpen;

    return (
        <RightPanelContext.Provider
            value={{
                motion,
                finishMotion,
                isOpen,
                usesOverlayLayout,
                isOverlay,
                toggle,
                open,
                close,
                closeOnItemClick,
                contentEl,
                registerContentEl,
                title,
                actionButton,
                setHeaderContent,
            }}
        >
            {children}
        </RightPanelContext.Provider>
    );
};

export const useRightPanel = (): RightPanelContextValue => {
    const ctx = useOptionalRightPanel();
    if (!ctx) {
        throw new Error('useRightPanel must be used within RightPanelProvider');
    }
    return ctx;
};

/**
 * The right panel state, or `null` on the full-screen routes that render outside the main layout
 * (the AI paper trail). Only for code that has to work on both — a missing provider there means
 * there is no right panel, not a bug. Anything inside the layout should use `useRightPanel` and
 * let it throw.
 */
export const useOptionalRightPanel = (): RightPanelContextValue | null => useContext(RightPanelContext);
