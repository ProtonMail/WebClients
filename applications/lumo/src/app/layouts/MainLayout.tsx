import { type ReactNode, lazy, useRef } from 'react';
import { useRouteMatch } from 'react-router-dom';

import { clsx } from 'clsx';

import { OfferStartupModal } from '@proton/offers-delivery/components/OfferStartupModal';
import { OfferTopBanner } from '@proton/offers-delivery/components/OfferTopBanner';

import { useNativeRightPanelLayoutApi } from '../components/Composer/hooks/useNativeRightPanelLayoutApi';
import { useNativeSidebarLayoutApi } from '../components/Composer/hooks/useNativeSidebarLayoutApi';
import { ArtifactPanelHost } from '../components/Conversation/artifact/ArtifactPanelHost';
import { MasterKeyBanner } from '../components/MasterKeyBanner';
import HighLoadWarning from '../components/Notifications/HighLoadWarning';
import { RightDrawer } from '../components/RightDrawer';
import { useGuestMigrationNotification } from '../components/useGuestMigrationNotification';
import { useDataLossWarningNotification } from '../hooks/useDataLossWarningNotification';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLocalSaveFailedNotification } from '../hooks/useLocalSaveFailedNotification';
import { useResourceLimitNotifications } from '../hooks/useResourceLimitNotifications';
import { useUserSettingsLoadFailedNotification } from '../hooks/useUserSettingsLoadFailedNotification';
import { ArtifactPanelHostProvider } from '../providers/ArtifactPanelHostProvider';
import { ConversationAttentionProvider } from '../providers/ConversationAttentionProvider';
import { DragAreaProvider } from '../providers/DragAreaProvider';
import { GhostChatProvider } from '../providers/GhostChatProvider';
import { useIsGuest } from '../providers/IsGuestProvider';
import { RightPanelProvider, useRightPanel } from '../providers/RightPanelProvider';
import { SearchModalProvider, useSearchModal } from '../providers/SearchModalProvider';
import { SidebarProvider, useSidebar } from '../providers/SidebarProvider';
import { MainLayoutAnimatedBackground } from './MainLayoutAnimatedBackground';
import LumoSidebar from './sidebar/LumoSidebar';

import './MainLayout.scss';

interface Props {
    children: ReactNode;
}

const MainLayoutContent = ({ children }: Props) => {
    const chatRef = useRef<HTMLElement | null>(null);
    const isHomepage = !!useRouteMatch({ path: '/', exact: true });
    const { openSearchModal } = useSearchModal();
    const { close, isOpen, isOverlay, motion, toggle, usesOverlayLayout } = useRightPanel();
    const { isSmallScreen, smallScreenMode } = useSidebar();
    const isSidebarOverlay = !isOverlay && isSmallScreen && smallScreenMode === 'overlay';
    const isGuest = useIsGuest();

    useGuestMigrationNotification();
    useResourceLimitNotifications();
    useDataLossWarningNotification();
    useUserSettingsLoadFailedNotification();
    useLocalSaveFailedNotification();
    useNativeSidebarLayoutApi();
    useNativeRightPanelLayoutApi(chatRef);

    useKeyboardShortcuts({ onOpenSearch: openSearchModal });

    return (
        <DragAreaProvider>
            <div className="outer-layout-background relative flex flex-row w-full h-full overflow-hidden lumo-bg-page reset4print">
                <div className="inner-layout-background absolute top-0 left-0 w-full h-full no-print">
                    <div className="flex flex-column flex-nowrap h-full flex-1 reset4print">
                        <div
                            className="main-layout-component relative flex flex-row flex-nowrap flex-1 w-full min-h-0 reset4print md:p-2 md:pr-0"
                            role="presentation"
                            onKeyDown={(event) => {
                                if (
                                    isOverlay &&
                                    event.key === 'Escape' &&
                                    !event.defaultPrevented &&
                                    event.target instanceof Element &&
                                    event.target.closest('.right-drawer--overlay')
                                ) {
                                    event.stopPropagation();
                                    close({ animate: true });
                                }
                            }}
                        >
                            <div
                                className="lumo-sidebar-shell shrink-0 h-full min-h-0 self-stretch"
                                ref={(element) => {
                                    if (element) element.inert = isOverlay;
                                }}
                            >
                                <LumoSidebar isOverlay={isSidebarOverlay} />
                            </div>
                            <main
                                ref={(element) => {
                                    chatRef.current = element;
                                    if (element) element.inert = isOverlay || isSidebarOverlay;
                                }}
                                className="relative flex flex-column flex-nowrap flex-1 min-w-0 overflow-hidden reset4print md:pr-2 md:rounded-xl"
                            >
                                {isHomepage && <MainLayoutAnimatedBackground />}
                                <HighLoadWarning />
                                <MasterKeyBanner />
                                {!isGuest && <OfferTopBanner />}
                                {children}
                            </main>
                            <ArtifactPanelHost inert={isOverlay || isSidebarOverlay} />
                            {usesOverlayLayout && (
                                <div
                                    className={clsx(
                                        'lumo-panel-backdrop',
                                        isOverlay && 'lumo-panel-backdrop--expanded',
                                        motion && 'lumo-panel-backdrop--animate'
                                    )}
                                    aria-hidden="true"
                                    onClick={toggle}
                                />
                            )}
                            {(isOpen || motion === 'closing') && <RightDrawer />}
                            {!isGuest && <OfferStartupModal />}
                        </div>
                    </div>
                </div>
            </div>
        </DragAreaProvider>
    );
};

const DriveIndexingProviderLazy = lazy(() =>
    import('../providers/DriveIndexingProvider').then((m) => ({ default: m.DriveIndexingProvider }))
);

export const MainLayout = ({ children }: Props) => {
    const isGuest = useIsGuest();
    return (
        <GhostChatProvider>
            <SidebarProvider defaultMode={isGuest ? 'expanded' : 'hidden'}>
                <SearchModalProvider>
                    <RightPanelProvider>
                        <ConversationAttentionProvider>
                            <ArtifactPanelHostProvider>
                                {!isGuest ? (
                                    <DriveIndexingProviderLazy>
                                        <MainLayoutContent children={children} />
                                    </DriveIndexingProviderLazy>
                                ) : (
                                    <MainLayoutContent children={children} />
                                )}
                            </ArtifactPanelHostProvider>
                        </ConversationAttentionProvider>
                    </RightPanelProvider>
                </SearchModalProvider>
            </SidebarProvider>
        </GhostChatProvider>
    );
};
