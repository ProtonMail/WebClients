import { Suspense, lazy, memo, useEffect, useRef } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Scroll } from '@proton/atoms/Scroll/Scroll';
import useFocusTrap from '@proton/components/components/focus/useFocusTrap';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import AppsDropdown from '@proton/components/containers/app/AppsDropdown';
import { useOfferNavbarEntry } from '@proton/offers-delivery/components/useOfferNavbarEntry';
import lumoCatIcon from '@proton/styles/assets/img/lumo/lumo-cat-icon.svg';

import { GuestSidebarSignInSection } from '../../components/Guest/ChatHistoryUpsell.tsx/GuestSidebarSignInSection';
import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { SearchModal } from '../../components/Modals/SearchModal/SearchModal';
import SettingsModal from '../../components/Modals/SettingsModal/SettingsModal';
import { hasVisitedApiDocs } from '../../features/api-docs/apiDocsVisit';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { useSearchModal } from '../../providers/SearchModalProvider';
import { useSidebar } from '../../providers/SidebarProvider';
import { LumoSidebarUpsell } from '../../upsells';
import LumoLogoHeader from '../header/LumoLogo';
import { ScheduledSidebarSection } from './ScheduledSidebarSection';
import { ChatsSidebarSection } from './components/ChatsSidebarSection';
import { CustomizeSidebarButton } from './components/CustomizeSidebarButton';
import { LibrarySidebarButton } from './components/LibrarySidebarButton';
import { NewChatSidebarButton } from './components/NewChatSidebarButton';
import { SearchSection } from './components/SearchSection';
import { SidebarBottomUserArea } from './components/SidebarBottomUserArea';
import { SidebarItem } from './components/SidebarItem';
import { SidebarRouteButton } from './components/SidebarRouteButton';
import { useNativeComposerAccountApi } from './hooks/useNativeComposerAccountApi';
import { useSidebarVisibility } from './hooks/useSidebarVisibility';

import './LumoSidebar.scss';

const ProjectsSidebarSection = lazy(() =>
    import('./ProjectsSidebarSection').then((m) => ({ default: m.ProjectsSidebarSection }))
);

const LumoSidebarContent = () => {
    const { isSmallScreen, toggle, closeOnItemClick } = useSidebar();
    const { showMobileHeader, showSearch, showGallery, showLibrary, showSchedules, showCustomize } =
        useSidebarVisibility();
    const isGuest = useIsGuest();
    const offerEntry = useOfferNavbarEntry();
    const settingsModal = useModalStateObject();
    const {
        modalProps: searchModalProps,
        openModal: openSearchModal,
        render: searchModalRender,
    } = useModalStateObject();
    const { registerOpenFunction } = useSearchModal();

    const { apiKeyManagement } = useLumoFlags();

    useEffect(() => {
        registerOpenFunction(() => openSearchModal(true));
    }, [openSearchModal, registerOpenFunction]);

    useNativeComposerAccountApi();

    return (
        <>
            <div
                className={clsx(
                    'lumo-sidebar flex flex-column flex-nowrap flex-1 min-h-0',
                    isGuest && 'lumo-sidebar--guest'
                )}
            >
                {showMobileHeader && (
                    <div className="lumo-sidebar-mobile-header flex flex-row flex-nowrap shrink-0 items-center px-4 py-3 border-bottom lumo-border">
                        <img src={lumoCatIcon} alt="Lumo" className="lumo-sidebar-mobile-header-logo shrink-0" />
                        <button
                            className="flex shrink-0 items-center justify-center ml-auto radius-8 lumo-color-glyph-mid interactive-pseudo-inset"
                            onClick={toggle}
                            aria-label={c('collider_2025:Button').t`Close sidebar`}
                            data-focus-trap-fallback
                            style={{ width: '32px', height: '32px' }}
                        >
                            <LumoIcon name="ChevronLeft" size={16} />
                        </button>
                    </div>
                )}

                <div className="sidebar-top shrink-0">
                    <NewChatSidebarButton />
                </div>

                <Scroll className="sidebar-main-scroll flex flex-column flex-1 min-h-0" scrollContained>
                    <div className="sidebar-section flex flex-column gap-1">
                        {showSearch && <SearchSection onSearchClick={() => openSearchModal(true)} />}
                        {showSchedules && (
                            <SidebarRouteButton
                                icon="Clock"
                                label={c('collider_2025:Button').t`Scheduled`}
                                onItemClick={closeOnItemClick}
                                pathname="/schedules"
                                exact
                            />
                        )}
                        {showGallery && (
                            <SidebarRouteButton
                                icon="Images"
                                label={c('collider_2025:Button').t`Images`}
                                onItemClick={closeOnItemClick}
                                pathname="/images"
                            />
                        )}
                        {showLibrary && <LibrarySidebarButton onItemClick={closeOnItemClick} />}
                        {showCustomize && <CustomizeSidebarButton onItemClick={closeOnItemClick} />}
                        {apiKeyManagement && (
                            <SidebarRouteButton
                                icon="CodeXml"
                                label={c('collider_2025:Button').t`API`}
                                onItemClick={closeOnItemClick}
                                pathname="/docs/api"
                                getDestination={() => (hasVisitedApiDocs() ? '/docs/api#api-usage' : '/docs/api')}
                            />
                        )}
                        {!isGuest && (
                            <SidebarRouteButton
                                icon="MessagesSquare"
                                label={c('collider_2025:Button').t`All chats`}
                                onItemClick={closeOnItemClick}
                                pathname="/chats"
                            />
                        )}
                    </div>
                    <Suspense fallback={null}>
                        <ProjectsSidebarSection onItemClick={closeOnItemClick} isSmallScreen={isSmallScreen} />
                    </Suspense>
                    {showSchedules && <ScheduledSidebarSection onItemClick={closeOnItemClick} />}
                    <ChatsSidebarSection onItemClick={closeOnItemClick} />
                </Scroll>

                <div className="sidebar-section sidebar-bottom flex flex-column shrink-0 gap-2 pt-2">
                    <SidebarItem
                        icon="Settings"
                        label={c('collider_2025:Button').t`Settings`}
                        onClick={() => settingsModal.openModal(true)}
                    />
                    {isGuest ? <GuestSidebarSignInSection /> : (offerEntry.button ?? <LumoSidebarUpsell />)}
                    <SidebarBottomUserArea />
                </div>
            </div>
            {settingsModal.render && <SettingsModal {...settingsModal.modalProps} />}
            {searchModalRender && <SearchModal {...searchModalProps} />}
            {offerEntry.modal}
        </>
    );
};

const LumoSidebarHeader = () => {
    const isGuest = useIsGuest();
    return (
        <div className="lumo-sidebar-header hidden flex-row flex-nowrap items-center justify-space-between pl-5 pr-4 pt-2 md:flex">
            <LumoLogoHeader />
            {!isGuest && <AppsDropdown />}
        </div>
    );
};

const LumoSidebar = ({ isOverlay }: { isOverlay: boolean }) => {
    const { isSmallScreen, smallScreenMode, largeScreenMode, animateTransitions, closeOverlay } = useSidebar();
    const sidebarRef = useRef<HTMLDivElement | null>(null);
    const focusTrapProps = useFocusTrap({ active: isOverlay, disableRestoreByPointer: false, rootRef: sidebarRef });

    return (
        <>
            <div
                className={clsx(
                    'lumo-sidebar-backdrop lumo-panel-backdrop',
                    smallScreenMode === 'overlay' && 'lumo-panel-backdrop--expanded',
                    animateTransitions && 'lumo-panel-backdrop--animate'
                )}
                aria-hidden="true"
                onClick={closeOverlay}
            />
            <div
                ref={(element) => {
                    sidebarRef.current = element;
                    if (element) element.inert = isSmallScreen && !isOverlay;
                }}
                {...focusTrapProps}
                role={isOverlay ? 'dialog' : undefined}
                aria-modal={isOverlay || undefined}
                aria-label={isOverlay ? c('Label').t`Navigation` : undefined}
                onKeyDown={(event) => {
                    if (
                        isOverlay &&
                        event.key === 'Escape' &&
                        !event.defaultPrevented &&
                        event.target instanceof Node &&
                        event.currentTarget.contains(event.target)
                    ) {
                        event.stopPropagation();
                        closeOverlay();
                    }
                }}
                className={clsx(
                    'lumo-sidebar-container sidebar no-print radius-16 lumo-bg-panel',
                    largeScreenMode === 'expanded'
                        ? 'sidebar--large-screen-expanded'
                        : 'sidebar--large-screen-collapsed',
                    smallScreenMode === 'overlay'
                        ? 'sidebar--small-screen-expanded'
                        : 'sidebar--small-screen-collapsed',
                    animateTransitions && 'sidebar--animate'
                )}
            >
                <div className="lumo-sidebar-inner flex flex-column flex-nowrap flex-1 min-h-0">
                    <div className="shrink-0">
                        <LumoSidebarHeader />
                    </div>
                    <LumoSidebarContent />
                </div>
            </div>
        </>
    );
};

export default memo(LumoSidebar);
