import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useRouteMatch } from 'react-router-dom';

import { c } from 'ttag';

import { useIsGuest } from '../../providers/IsGuestProvider';
import { useLumoSelector } from '../../redux/hooks';
import { selectConversationById } from '../../redux/selectors';
import type { ConversationId, SpaceId } from '../../types';
import { isInternalLumoHost } from '../../util/internalHost';
import { ApiUsageTab } from './ApiUsageTab';
import { NotificationsTab } from './NotificationsTab';
import { PerformanceTab } from './PerformanceTab';
import { RenderingTab } from './RenderingTab';
import { SearchTab } from './SearchTab';
import { StorageTab } from './StorageTab';
import { VirtualizationTab } from './VirtualizationTab';

import './DebugView.scss';

// Internal hosts only: its own chunk, as it bundles test plan data that production never needs.
const PlansTab = lazy(() => import('./PlansTab').then((module) => ({ default: module.PlansTab })));

interface ConversationRouteParams {
    conversationId: ConversationId;
}

interface ProjectRouteParams {
    projectId: SpaceId;
}

type ActiveTab =
    | 'performance'
    | 'virtualization'
    | 'rendering'
    | 'search'
    | 'notifications'
    | 'storage'
    | 'api-usage'
    | 'plans';

const DEBUG_FLAG_KEY = 'lumo_debug_perf';
const MIN_PANEL_WIDTH = 256;
const MIN_PANEL_HEIGHT = 160;
const PANEL_KEYBOARD_STEP = 16;

type PanelPosition = { left: number; top: number };
type PanelSize = { width: number; height: number };
type ResizeDirection = readonly [horizontal: -1 | 0 | 1, vertical: -1 | 0 | 1];
type PointerAction = { kind: 'move' } | { kind: 'resize'; direction: ResizeDirection };
type PointerGesture = { id: number; x: number; y: number; bounds: DOMRect } & PointerAction;

const resizeHandles = {
    'top-left': [-1, -1],
    top: [0, -1],
    'top-right': [1, -1],
    right: [1, 0],
    'bottom-right': [1, 1],
    bottom: [0, 1],
    'bottom-left': [-1, 1],
    left: [-1, 0],
} satisfies Record<string, ResizeDirection>;

const directions: Record<string, readonly [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
};

const clampPosition = (element: HTMLElement, position: PanelPosition): PanelPosition => ({
    left: Math.max(0, Math.min(position.left, document.documentElement.clientWidth - element.offsetWidth)),
    top: Math.max(0, Math.min(position.top, document.documentElement.clientHeight - element.offsetHeight)),
});

const DebugView = () => {
    const isGuest = useIsGuest();
    const isLoggedIn = !isGuest;
    const conversationMatch = useRouteMatch<ConversationRouteParams>('/c/:conversationId');
    const projectMatch = useRouteMatch<ProjectRouteParams>('/projects/:projectId');
    const currentConversationId = conversationMatch?.params.conversationId;
    const currentConversation = useLumoSelector((state) =>
        currentConversationId ? selectConversationById(currentConversationId)(state) : undefined
    );
    const currentSpaceId = projectMatch?.params.projectId ?? currentConversation?.spaceId;

    const [isVisible, setIsVisible] = useState(false);
    const [activeTabState, setActiveTab] = useState<ActiveTab>('performance');
    const [panelPosition, setPanelPosition] = useState<PanelPosition>();
    const [panelSize, setPanelSize] = useState<PanelSize>();
    const panelRef = useRef<HTMLDivElement>(null);
    const gesture = useRef<PointerGesture | null>(null);

    useLayoutEffect(() => {
        const panel = panelRef.current;
        if (!isVisible || !panel) return;

        const keepInsideWindow = () => {
            setPanelPosition((previous) => {
                if (!previous) return previous;
                const next = clampPosition(panel, previous);
                return next.left === previous.left && next.top === previous.top ? previous : next;
            });
        };
        keepInsideWindow();
        window.addEventListener('resize', keepInsideWindow);
        const observer = new ResizeObserver(keepInsideWindow);
        observer.observe(panel);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', keepInsideWindow);
            gesture.current = null;
        };
    }, [isVisible]);

    /** Capture the starting bounds and keep receiving pointer events outside the handle. */
    const startGesture = (event: ReactPointerEvent<HTMLElement>, action: PointerAction) => {
        const panel = panelRef.current;
        if (!panel || !event.isPrimary || event.button !== 0 || gesture.current) return;
        gesture.current = {
            ...action,
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            bounds: panel.getBoundingClientRect(),
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    /** Move only the chosen sides, keeping the panel within the viewport. */
    const resizePanel = (bounds: DOMRect, [horizontal, vertical]: ResizeDirection, dx: number, dy: number) => {
        const { clientWidth, clientHeight } = document.documentElement;
        let { left, right, top, bottom } = bounds;
        if (horizontal < 0) left = Math.max(0, Math.min(left + dx, right - MIN_PANEL_WIDTH));
        if (horizontal > 0) right = Math.min(clientWidth, Math.max(right + dx, left + MIN_PANEL_WIDTH));
        if (vertical < 0) top = Math.max(0, Math.min(top + dy, bottom - MIN_PANEL_HEIGHT));
        if (vertical > 0) bottom = Math.min(clientHeight, Math.max(bottom + dy, top + MIN_PANEL_HEIGHT));
        setPanelPosition({ left, top });
        setPanelSize({ width: right - left, height: bottom - top });
    };

    const updateGesture = (event: ReactPointerEvent<HTMLElement>) => {
        const panel = panelRef.current;
        const active = gesture.current;
        if (!panel || !active || active.id !== event.pointerId) return;
        const dx = event.clientX - active.x;
        const dy = event.clientY - active.y;
        if (active.kind === 'resize') resizePanel(active.bounds, active.direction, dx, dy);
        else setPanelPosition(clampPosition(panel, { left: active.bounds.left + dx, top: active.bounds.top + dy }));
    };

    const stopGesture = (event: ReactPointerEvent<HTMLElement>) => {
        if (gesture.current?.id === event.pointerId) gesture.current = null;
    };

    /** Use arrow keys for the same adjustments as dragging and Home to reset. */
    const adjustWithKeyboard = (event: ReactKeyboardEvent<HTMLElement>, action: PointerAction) => {
        const panel = panelRef.current;
        if (!panel) return;
        if (event.key === 'Home') {
            event.preventDefault();
            setPanelPosition(undefined);
            if (action.kind === 'resize') setPanelSize(undefined);
            return;
        }
        const direction = directions[event.key];
        if (!direction) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        const dx = direction[0] * PANEL_KEYBOARD_STEP;
        const dy = direction[1] * PANEL_KEYBOARD_STEP;
        if (action.kind === 'resize') resizePanel(rect, action.direction, dx, dy);
        else setPanelPosition(clampPosition(panel, { left: rect.left + dx, top: rect.top + dy }));
    };

    const pointerHandlers = {
        onPointerMove: updateGesture,
        onPointerUp: stopGesture,
        onPointerCancel: stopGesture,
        onLostPointerCapture: stopGesture,
    };

    useEffect(() => {
        const checkDebug = () => {
            setIsVisible(localStorage.getItem(DEBUG_FLAG_KEY) === 'true');
        };
        checkDebug();
        window.addEventListener('storage', checkDebug);
        return () => window.removeEventListener('storage', checkDebug);
    }, []);

    useEffect(() => {
        const handleKeyPress = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'P') {
                e.preventDefault();
                const newState = !isVisible;
                setIsVisible(newState);
                localStorage.setItem(DEBUG_FLAG_KEY, String(newState));
            }
        };
        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, [isVisible]);

    const isInternalHost = isInternalLumoHost();

    // Derive the active tab so a hidden tab can't be shown even briefly.
    const isTabHidden =
        (!isLoggedIn &&
            (activeTabState === 'search' ||
                activeTabState === 'storage' ||
                activeTabState === 'api-usage' ||
                activeTabState === 'plans')) ||
        (!isInternalHost &&
            (activeTabState === 'virtualization' ||
                activeTabState === 'rendering' ||
                activeTabState === 'notifications' ||
                activeTabState === 'plans'));
    const activeTab: ActiveTab = isTabHidden ? 'performance' : activeTabState;

    if (!isVisible) return null;

    const tabs: { id: ActiveTab; label: string }[] = [
        { id: 'performance', label: c('lumo: Debug View').t`Performance` },
        ...(isInternalHost
            ? [
                  { id: 'virtualization' as const, label: c('lumo: Debug View').t`Virtualization` },
                  { id: 'rendering' as const, label: c('lumo: Debug View').t`Rendering` },
              ]
            : []),
        ...(isLoggedIn ? [{ id: 'search' as const, label: c('lumo: Debug View').t`Search` }] : []),
        ...(isInternalHost ? [{ id: 'notifications' as const, label: c('lumo: Debug View').t`Notifications` }] : []),
        ...(isLoggedIn ? [{ id: 'api-usage' as const, label: c('lumo: Debug View').t`API usage` }] : []),
        ...(isLoggedIn ? [{ id: 'storage' as const, label: c('lumo: Debug View').t`Storage` }] : []),
        ...(isLoggedIn && isInternalHost ? [{ id: 'plans' as const, label: c('lumo: Debug View').t`Plans` }] : []),
    ];

    const renderActiveTab = () => {
        switch (activeTab) {
            case 'virtualization':
                return <VirtualizationTab />;
            case 'rendering':
                return <RenderingTab />;
            case 'search':
                return <SearchTab enabled={activeTab === 'search'} />;
            case 'notifications':
                return (
                    <NotificationsTab currentConversationId={currentConversationId} currentSpaceId={currentSpaceId} />
                );
            case 'api-usage':
                return <ApiUsageTab />;
            case 'plans':
                return (
                    <Suspense fallback={null}>
                        <PlansTab />
                    </Suspense>
                );
            case 'storage':
                return <StorageTab currentConversationId={currentConversationId} showInternalTools={isInternalHost} />;
            case 'performance':
            default:
                return <PerformanceTab isVisible={isVisible} />;
        }
    };

    return (
        <div
            ref={panelRef}
            className={`debug-view${panelPosition ? ' debug-view--positioned' : ''} radius-12 lumo-color-glyph lumo-bg-panel lumo-elevation-4`}
            style={{ ...panelPosition, ...panelSize }}
        >
            {Object.entries(resizeHandles).map(([handle, direction]) => {
                const keyboardHandle = handle === 'top-left' || handle === 'bottom-right';
                const action = { kind: 'resize', direction } as const;
                return (
                    <div
                        key={handle}
                        className="debug-view-resize-handle"
                        data-handle={handle}
                        role={keyboardHandle ? 'group' : undefined}
                        aria-label={
                            handle === 'top-left'
                                ? c('lumo: Debug View').t`Resize Debug View with the arrow keys`
                                : handle === 'bottom-right'
                                  ? c('lumo: Debug View').t`Resize Debug View from the bottom right with the arrow keys`
                                  : undefined
                        }
                        aria-hidden={!keyboardHandle || undefined}
                        tabIndex={keyboardHandle ? 0 : undefined}
                        onPointerDown={(event) => startGesture(event, action)}
                        onKeyDown={keyboardHandle ? (event) => adjustWithKeyboard(event, action) : undefined}
                        {...pointerHandlers}
                    />
                );
            })}
            <div className="debug-view-content py-4 px-5">
                <button
                    type="button"
                    className="debug-view-drag-handle debug-view-header gap-1.5 w-full mb-3 lumo-title-small lumo-color-glyph-brand-text"
                    aria-label={c('lumo: Debug View').t`Move Debug View with the arrow keys`}
                    onPointerDown={(event) => startGesture(event, { kind: 'move' })}
                    onKeyDown={(event) => adjustWithKeyboard(event, { kind: 'move' })}
                    {...pointerHandlers}
                >
                    <span className="debug-view-header-icon">⚡</span>
                    {c('lumo: Debug View').t`Debug View`}
                </button>

                <div className="debug-view-tabs border-bottom lumo-border gap-1 mb-3 pb-2" role="tablist">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            role="tab"
                            aria-selected={activeTab === tab.id}
                            className={`debug-view-tab py-1.5 px-1 ${activeTab === tab.id ? 'debug-view-tab--active' : ''} lumo-label-small`}
                            onClick={() => setActiveTab(tab.id)}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {renderActiveTab()}

                <div className="debug-view-hint mt-3">
                    <strong>Cmd/Ctrl + Shift + P</strong> {c('lumo: Debug View').t`to toggle`}
                </div>
            </div>
        </div>
    );
};

export default DebugView;
