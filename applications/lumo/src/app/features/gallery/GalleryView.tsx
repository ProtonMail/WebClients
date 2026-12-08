import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import type { RefObjectReact18Compat } from '@proton/atoms/helpers/RefObjectReact18Compat';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import lumoImageLight from '@proton/styles/assets/img/lumo/lumo-image-light.svg';
import lumojiCreateDark from '@proton/styles/assets/img/lumo/lumoji-create-dark.svg';
import lumojiCreateLight from '@proton/styles/assets/img/lumo/lumoji-create-light.svg';

import { ComposerComponent } from '../../components/Composer/ComposerComponent';
import { ComposerPreInputPortal } from '../../components/Composer/ComposerPreInputPortal';
import { useFileHandling } from '../../components/Composer/hooks/useFileHandling';
import { useNativeComposerVisibilityApi } from '../../components/Composer/hooks/useNativeComposerVisibilityApi';
import { FilesManagementView } from '../../components/Files';
import { GuestSignInState } from '../../components/Guest/GuestSignInState/GuestSignInState';
import { LazyLottie } from '../../components/LazyLottie';
import type { DrawingMode } from '../../features/drawingcanvas/types';
// import { useLumoNavigate as useNavigate } from '../../hooks/useLumoNavigate';
import { LumoLayoutWithDrawer } from '../../layouts/LumoLayout';
import { useLumoTheme } from '../../providers';
import { useConversationActions } from '../../providers/ConversationActionsProvider';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { useSidebar } from '../../providers/SidebarProvider';
import { injectNativeImageGenerationHelper } from '../../remote/nativeComposerBridgeHelpers';
import { ComposerMode } from '../../types';
import { base64ToFile } from '../../util/imageHelpers';
import { CreatedGrid } from './CreatedGrid';
import { ExploreGalleryGrid } from './ExploreGalleryGrid';
import { GalleryImageLimitUpsell } from './GalleryImageLimitUpsell';
import { useGeneratedGalleryImages } from './hooks/useGeneratedGalleryImages';
import { useNativeComposerImageGenerationStateApi } from './hooks/useNativeComposerImageGenerationStateApi';

import './GalleryView.scss';

type GalleryTab = 'create' | 'gallery';

const getGalleryEmptyAnimation = () =>
    import(
        /* webpackChunkName: "lumo-gallery-empty-animation" */
        '../../components/Animations/lumo-image.json'
    );

const GalleryEmpty = () => {
    return (
        <div className="gallery-empty gap-1 px-6 py-8">
            <LazyLottie getAnimationData={getGalleryEmptyAnimation} loop autoplay className="gallery-empty__lottie" />
            <div className="gallery-empty-container flex flex-column items-center justify-center gap-2 mt-4 text-center">
                <p className="m-0 lumo-title-medium lumo-color-glyph">
                    {c('collider_2025:Title').t`Your image gallery is empty`}
                </p>
                {/* <p className="lumo-color-glyph-mid lumo-body-medium m-0">
                    {c('collider_2025:Info').t`Generate images, apply styles, and sketch ideas.`}
                </p> */}
            </div>
        </div>
    );
};

interface GalleryComposerPanelProps {
    isSmallScreen: boolean;
    handleSendMessage: ReturnType<typeof useConversationActions>['handleSendMessage'];
    isProcessingAttachment: boolean;
    composerPrefill: string | undefined;
    gallerySketchTrigger: boolean;
    onShowDriveBrowser: () => void;
}

const GalleryComposerPanel = ({
    isSmallScreen,
    handleSendMessage,
    isProcessingAttachment,
    composerPrefill,
    gallerySketchTrigger,
    onShowDriveBrowser,
}: GalleryComposerPanelProps) => {
    return (
        <div className={clsx('gallery-bottom w-full', !isSmallScreen && 'absolute')}>
            <div className="gallery-inner mx-auto">
                <div className="gallery-composer-wrapper">
                    <ComposerPreInputPortal>
                        <GalleryImageLimitUpsell />
                    </ComposerPreInputPortal>
                    <ComposerComponent
                        composerMode={ComposerMode.GALLERY}
                        handleSendMessage={handleSendMessage}
                        isProcessingAttachment={isProcessingAttachment}
                        prefillQuery={composerPrefill}
                        autoOpenSketch={gallerySketchTrigger}
                        onShowDriveBrowser={onShowDriveBrowser}
                        placeholder={c('collider_2025:Placeholder').t`Describe your image...`}
                    />
                </div>
            </div>
        </div>
    );
};

interface GalleryTabContentProps {
    hasImages: boolean;
    createdScrollRef: RefObjectReact18Compat<HTMLDivElement>;
    galleryImages: ReturnType<typeof useGeneratedGalleryImages>;
    handleSketchEditExport: (imageData: string, mode: DrawingMode, description: string) => Promise<void>;
    isSmallScreen: boolean;
    handleSendMessage: ReturnType<typeof useConversationActions>['handleSendMessage'];
    isProcessingAttachment: boolean;
    composerPrefill: string | undefined;
    gallerySketchTrigger: boolean;
    onTryPrompt: (prompt: string) => void;
    onShowDriveBrowser: () => void;
}

const GalleryTabContent = ({
    hasImages,
    createdScrollRef,
    galleryImages,
    handleSketchEditExport,
    isSmallScreen,
    handleSendMessage,
    isProcessingAttachment,
    composerPrefill,
    gallerySketchTrigger,
    onTryPrompt,
    onShowDriveBrowser,
}: GalleryTabContentProps) => {
    const itemCount = galleryImages.sections.reduce((n, s) => n + s.items.length, 0);
    const showExplore = !hasImages || (galleryImages.status === 'loaded' && itemCount <= 10);
    const scrollPbStyle = !isSmallScreen ? ({ '--gallery-scroll-pb': '8rem' } as React.CSSProperties) : undefined;

    const composerPanel = (
        <GalleryComposerPanel
            isSmallScreen={isSmallScreen}
            handleSendMessage={handleSendMessage}
            isProcessingAttachment={isProcessingAttachment}
            composerPrefill={composerPrefill}
            gallerySketchTrigger={gallerySketchTrigger}
            onShowDriveBrowser={onShowDriveBrowser}
        />
    );

    if (!hasImages) {
        return (
            <>
                <div ref={createdScrollRef} className="gallery-created-scroll" style={scrollPbStyle}>
                    <GalleryEmpty />
                    <div className="gallery-inner mx-auto max-w-full">
                        <ExploreGalleryGrid onTryPrompt={onTryPrompt} />
                    </div>
                </div>
                {composerPanel}
            </>
        );
    }

    return (
        <>
            <div
                ref={createdScrollRef}
                className="gallery-created-scroll"
                style={showExplore ? scrollPbStyle : undefined}
            >
                <div className="gallery-inner mx-auto max-w-full">
                    <CreatedGrid
                        sections={galleryImages.sections}
                        status={galleryImages.status}
                        hasMore={galleryImages.hasMore}
                        loadMore={galleryImages.loadMore}
                        onExport={handleSketchEditExport}
                    />
                    {showExplore && <ExploreGalleryGrid onTryPrompt={onTryPrompt} />}
                </div>
            </div>
            {composerPanel}
        </>
    );
};

interface CreateTabContentProps {
    handleSendMessage: ReturnType<typeof useConversationActions>['handleSendMessage'];
    isProcessingAttachment: boolean;
    composerPrefill: string | undefined;
    gallerySketchTrigger: boolean;
    onShowDriveBrowser: () => void;
    // onSuggestionClick: (suggestion: GalleryPromptSuggestion) => void;
}

const CreateTabContent = ({
    handleSendMessage,
    isProcessingAttachment,
    composerPrefill,
    gallerySketchTrigger,
    onShowDriveBrowser,
    // onSuggestionClick,
}: CreateTabContentProps) => {
    const { isDarkLumoTheme } = useLumoTheme();
    return (
        <div className="main-container-component flex flex-column flex-nowrap flex-1 radius-16">
            <div
                className="flex *:min-size-auto flex-column flex-nowrap flex-1 mx-auto justify-center items-center w-full md:max-w-custom lg:max-w-custom pt-0 main-container-content"
                style={{
                    '--md-max-w-custom': '90%',
                    '--lg-max-w-custom': '43rem',
                }}
            >
                <div className="lumo-welcome-section flex flex-column items-center w-full text-center">
                    <img src={isDarkLumoTheme ? lumojiCreateDark : lumojiCreateLight} alt="" className={'pb-4'} />
                    <h1 className="relative z-10 mb-8 lumo-headline-small text-wrap-balance text-center">
                        {c('collider_2025:Title').t`What do you want to create today?`}
                    </h1>
                </div>
                <div className="composer-container md:px-4 w-full">
                    <ComposerPreInputPortal>
                        <GalleryImageLimitUpsell />
                    </ComposerPreInputPortal>
                    <ComposerComponent
                        composerMode={ComposerMode.GALLERY}
                        handleSendMessage={handleSendMessage}
                        isProcessingAttachment={isProcessingAttachment}
                        prefillQuery={composerPrefill}
                        autoOpenSketch={gallerySketchTrigger}
                        onShowDriveBrowser={onShowDriveBrowser}
                        placeholder={c('collider_2025:Placeholder').t`Describe your image...`}
                        fixedOnSmallScreen
                    />
                </div>
                {/* <DiscoverList onSuggestionClick={onSuggestionClick} /> */}
            </div>
        </div>
    );
};

type GalleryViewLayout = 'standalone' | 'embedded';

export interface GalleryViewProps {
    isProcessingAttachment: boolean;
    prefillQuery?: string;
    /** Standalone `/images` page (Create / Gallery tabs). Embedded omits tabs inside Library. */
    layout?: GalleryViewLayout;
}

export const GalleryView = ({
    isProcessingAttachment,
    prefillQuery: externalPrefill,
    layout = 'standalone',
}: GalleryViewProps) => {
    const isEmbedded = layout === 'embedded';
    const { handleSendMessage } = useConversationActions();
    const { isSmallScreen } = useSidebar();
    const isGuest = useIsGuest();
    // const navigate = useNavigate();

    const { handleFilesSelected } = useFileHandling({ messageChain: [] });
    const editImageFileRef = useRef<HTMLInputElement>(null);
    const createdScrollRef = useRef<HTMLDivElement>(null);
    const filesContainerRef = useRef<HTMLDivElement>(null);
    const driveBrowserModal = useModalStateObject();
    const pendingEditPromptRef = useRef<string>('');
    const [composerPrefill, setComposerPrefill] = useState<string | undefined>(externalPrefill);
    const [gallerySketchTrigger] = useState(false);
    // Guests see only the sign-in state (no composer), so hide the native
    // composer while mounted as a guest. Visibility is restored on unmount.
    const nativeComposerVisibilityApi = useNativeComposerVisibilityApi({ hideComposer: isGuest });

    const galleryImages = useGeneratedGalleryImages();
    const hasImages = useMemo(
        () =>
            galleryImages.sections.some((s) => s.items.length > 0) ||
            galleryImages.status === 'loading' ||
            galleryImages.status === 'error',
        [galleryImages.sections, galleryImages.status]
    );

    const [activeTab, setActiveTab] = useState<GalleryTab>('gallery');

    const handleSketchEditExport = useCallback(
        async (imageData: string, _mode: DrawingMode, description: string) => {
            const file = base64ToFile(imageData, `edited-image-${Date.now()}.png`);
            handleFilesSelected([file]);
            const prompt = description || c('collider_2025:Prefill').t`Edit this image:`;
            setComposerPrefill(prompt);
            injectNativeImageGenerationHelper(prompt);
        },
        [handleFilesSelected]
    );

    // const handleSuggestionClick = useCallback(
    //     (suggestion: GalleryPromptSuggestion) => {
    //         if (suggestion.action === 'sketch') {
    //             if (nativeComposerVisibilityApi.showWebComposer()) {
    //                 setComposerPrefill(suggestion.getPrompt());
    //             }
    //             pendingEditPromptRef.current = suggestion.getPrompt();
    //             setGallerySketchTrigger(true);
    //             setTimeout(() => setGallerySketchTrigger(false), 0);
    //             injectNativeImageGenerationHelper(pendingEditPromptRef.current);
    //         } else if (suggestion.action === 'edit_image') {
    //             pendingEditPromptRef.current = suggestion.getPrompt();
    //             editImageFileRef.current?.click();
    //         } else {
    //             navigate(`/?q=${encodeURIComponent(suggestion.getPrompt())}`);
    //         }
    //     },
    //     [navigate, nativeComposerVisibilityApi]
    // );

    const handleTryPrompt = useCallback(
        (prompt: string) => {
            setComposerPrefill(prompt);
            if (!isEmbedded) {
                setActiveTab('create');
            }
        },
        [isEmbedded]
    );

    const handleShowDriveBrowser = useCallback(() => {
        driveBrowserModal.openModal(true);
    }, [driveBrowserModal]);

    // Suppress hover overlays while the created section is scrolling
    useEffect(() => {
        const el = createdScrollRef.current;
        if (!el) return;
        let timeout: ReturnType<typeof setTimeout>;
        const onScroll = () => {
            el.classList.add('is-scrolling');
            clearTimeout(timeout);
            timeout = setTimeout(() => el.classList.remove('is-scrolling'), 150);
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            el.removeEventListener('scroll', onScroll);
            clearTimeout(timeout);
        };
    }, []);

    const handleEditImageFileChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length === 0) return;
            handleFilesSelected(files);
            if (nativeComposerVisibilityApi.showWebComposer()) {
                setComposerPrefill(pendingEditPromptRef.current);
            }
            injectNativeImageGenerationHelper(pendingEditPromptRef.current);
            e.target.value = '';
        },
        [handleFilesSelected, nativeComposerVisibilityApi]
    );

    useNativeComposerImageGenerationStateApi();

    const guestGallery = (
        <div className="gallery-view">
            <GuestSignInState
                image={lumoImageLight}
                imageAlt=""
                title={c('collider_2025:Title').t`Sign in to build your gallery`}
                description={c('collider_2025:Info')
                    .t`Create images, apply styles, and sketch ideas. Sign in or create a free account to save your creations.`}
            />
        </div>
    );

    const galleryBody = (
        <div className="gallery-view">
            <input
                ref={editImageFileRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={handleEditImageFileChange}
            />
            {isEmbedded ? (
                <GalleryTabContent
                    hasImages={hasImages}
                    createdScrollRef={createdScrollRef}
                    galleryImages={galleryImages}
                    handleSketchEditExport={handleSketchEditExport}
                    isSmallScreen={isSmallScreen}
                    handleSendMessage={handleSendMessage}
                    isProcessingAttachment={isProcessingAttachment}
                    composerPrefill={composerPrefill}
                    gallerySketchTrigger={gallerySketchTrigger}
                    onTryPrompt={handleTryPrompt}
                    onShowDriveBrowser={handleShowDriveBrowser}
                />
            ) : (
                <>
                    {activeTab === 'create' && (
                        <CreateTabContent
                            handleSendMessage={handleSendMessage}
                            isProcessingAttachment={isProcessingAttachment}
                            composerPrefill={composerPrefill}
                            gallerySketchTrigger={gallerySketchTrigger}
                            onShowDriveBrowser={handleShowDriveBrowser}
                        />
                    )}
                    {activeTab === 'gallery' && (
                        <GalleryTabContent
                            hasImages={hasImages}
                            createdScrollRef={createdScrollRef}
                            galleryImages={galleryImages}
                            handleSketchEditExport={handleSketchEditExport}
                            isSmallScreen={isSmallScreen}
                            handleSendMessage={handleSendMessage}
                            isProcessingAttachment={isProcessingAttachment}
                            composerPrefill={composerPrefill}
                            gallerySketchTrigger={gallerySketchTrigger}
                            onTryPrompt={handleTryPrompt}
                            onShowDriveBrowser={handleShowDriveBrowser}
                        />
                    )}
                </>
            )}
            {driveBrowserModal.render && (
                <FilesManagementView
                    messageChain={[]}
                    filesContainerRef={filesContainerRef}
                    onClose={driveBrowserModal.modalProps.onClose}
                    modalProps={driveBrowserModal.modalProps}
                    initialShowDriveBrowser
                    forceModal
                />
            )}
        </div>
    );

    if (isGuest) {
        if (isEmbedded) {
            return guestGallery;
        }
        return <LumoLayoutWithDrawer drawer={{ disabled: true }}>{guestGallery}</LumoLayoutWithDrawer>;
    }

    if (isEmbedded) {
        return galleryBody;
    }

    return (
        <LumoLayoutWithDrawer
            drawer={{ disabled: true }}
            header={{
                component: (
                    <div className="gallery-tab-bar w-full">
                        <div className="gallery-tab-toggle gap-1 radius-full lumo-bg-control-fill-mid">
                            <button
                                className={`gallery-tab-toggle__btn py-1.5 px-5 radius-full lumo-label-large lumo-color-glyph-mid${activeTab === 'create' ? ' gallery-tab-toggle__btn--active' : ''}`}
                                onClick={() => setActiveTab('create')}
                                type="button"
                            >
                                {c('collider_2025:Tab').t`Create`}
                            </button>
                            <button
                                className={`gallery-tab-toggle__btn py-1.5 px-5 radius-full lumo-label-large lumo-color-glyph-mid${activeTab === 'gallery' ? ' gallery-tab-toggle__btn--active' : ''}`}
                                onClick={() => setActiveTab('gallery')}
                                type="button"
                            >
                                {c('collider_2025:Tab').t`Gallery`}
                            </button>
                        </div>
                    </div>
                ),
            }}
        >
            {galleryBody}
        </LumoLayoutWithDrawer>
    );
};
