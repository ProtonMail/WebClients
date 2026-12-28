import { Suspense, lazy, startTransition, useCallback, useEffect, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import PublicTopBanners from '@proton/components/containers/topBanners/PublicTopBanners';
import useAppTitle from '@proton/components/hooks/useAppTitle';

import type { DroppedFile } from './components/FileDrop';
import { FileDrop, createDroppedFile } from './components/FileDrop';
import { Footer } from './components/Footer';
import type { TranslateMode } from './components/Header';
import { Header } from './components/Header';
import { TextTranslator } from './components/TextTranslator';
import type { UpsellReason } from './components/UpsellPrompt';
import { useLanguageSelection } from './hooks/useLanguageSelection';
import type { DocumentsActivity } from './lib/documentQueue';
import { getFileMode } from './lib/fileKinds';
import { hasSeenOnboarding, markOnboardingSeen } from './lib/onboarding';
import { TRANSLATE_PAGE_TITLE } from './lib/pageTitle';
import type { Preferences } from './lib/preferences';
import { loadPreferences, savePreferences } from './lib/preferences';
import { MODE_PATHS, getModeFromPath, getModeTitle } from './lib/routes';
import type { TranslationStyle } from './lib/translationStyle';
import { useAccount } from './providers/AccountProvider';

// Images and documents are loaded when they are opened: text is what most visits are for.
const ImageTranslator = lazy(() =>
    import(/* webpackChunkName: "images" */ './components/ImageTranslator').then((module) => ({
        default: module.ImageTranslator,
    }))
);
// Shown now and then: the welcome on the first visit, and the prompt to upgrade with its checkout links. Not
// prefetched, so a visit that doesn't show them doesn't download them: they open in a transition, once loaded.
const OnboardingModal = lazy(() =>
    import(/* webpackChunkName: "onboarding" */ './components/OnboardingModal').then((module) => ({
        default: module.OnboardingModal,
    }))
);
const PrivacyModal = lazy(() =>
    import(/* webpackChunkName: "onboarding" */ './components/PrivacyModal').then((module) => ({
        default: module.PrivacyModal,
    }))
);
const UpsellPrompt = lazy(() =>
    import(/* webpackChunkName: "upsell" */ './components/UpsellPrompt').then((module) => ({
        default: module.UpsellPrompt,
    }))
);
const DocumentTranslator = lazy(() =>
    import(/* webpackChunkName: "documents" */ './components/DocumentTranslator').then((module) => ({
        default: module.DocumentTranslator,
    }))
);

export const TranslateApp = () => {
    const history = useHistory();
    const { pathname, search } = useLocation();
    const knownMode = getModeFromPath(pathname);
    const mode = knownMode ?? 'text';
    // The tab's title, as in the other apps: the page, then the app. Where the app starts, a visitor keeps the title
    // a search result shows, and a signed-in user has the name of the app alone.
    const { isSignedIn } = useAccount();
    useAppTitle(getModeTitle(mode), mode === 'text' && !isSignedIn ? TRANSLATE_PAGE_TITLE : undefined);
    // What follows the path is kept, such as the tier previewed in development.
    const openMode = (next: TranslateMode) => {
        // The mode that is open already is not a new step to go back from.
        if (MODE_PATHS[next] !== pathname) {
            history.push({ pathname: MODE_PATHS[next], search });
        }
    };
    useEffect(() => {
        if (!knownMode) {
            history.replace({ pathname: MODE_PATHS.text, search });
        }
    }, [knownMode]);
    // Counts the returns to the start, each of which begins a new, empty text.
    const [visit, setVisit] = useState(0);
    const [preferences, setPreferences] = useState<Preferences>(loadPreferences);
    // Not part of the saved preferences: it can describe the user's situation.
    const [context, setContext] = useState('');
    // Opened in a transition: otherwise a modal whose code is still loading waits behind the empty fallback for 300ms.
    const [upsellReason, setUpsellReason] = useState<UpsellReason | null>(null);
    const openUpsell = (reason: UpsellReason) => startTransition(() => setUpsellReason(reason));
    // Once per device: the welcome screen with what Translate promises. It opens after the first render: a modal
    // there would be placed under the backdrop the app adds for modals, which then covers it.
    const [onboarding, setOnboarding] = useState(false);
    useEffect(() => {
        if (!hasSeenOnboarding()) {
            startTransition(() => setOnboarding(true));
        }
    }, []);
    const [privacy, setPrivacy] = useState(false);
    const openPrivacy = () => startTransition(() => setPrivacy(true));

    useEffect(() => savePreferences(preferences), [preferences]);

    const style: TranslationStyle = { ...preferences.style, context };

    // Files dropped anywhere go to the mode that translates them, which opens for them: documents when one of them is
    // a document, which take them all, otherwise the mode of the first. One that neither images nor documents take goes
    // to the one open, or to documents, which say what they take.
    const [dropped, setDropped] = useState<{ mode: TranslateMode; file: DroppedFile }>();
    const handleDroppedFiles = (files: File[]) => {
        const hasDocument = files.some((file) => getFileMode(file) === 'document');
        const fileMode = hasDocument ? 'document' : (getFileMode(files[0]) ?? (mode === 'text' ? 'document' : mode));
        setDropped({ mode: fileMode, file: createDroppedFile(files) });
        openMode(fileMode);
    };
    const getDroppedFile = (forMode: TranslateMode) => (dropped?.mode === forMode ? dropped.file : undefined);

    // Documents stay once opened, hidden while another mode is shown: their list goes on being translated, and is
    // still there when they are opened again. Text and images start afresh, as they have nothing that long to lose.
    const [hasOpenedDocuments, setHasOpenedDocuments] = useState(mode === 'document');
    useEffect(() => {
        if (mode === 'document') {
            setHasOpenedDocuments(true);
        }
    }, [mode]);
    const isDocumentsShown = mode === 'document';
    const [documentsActivity, setDocumentsActivity] = useState<DocumentsActivity>();
    const loader = (
        <div className="flex-1 flex items-center justify-center">
            <CircleLoader size="medium" />
        </div>
    );

    const update = (patch: Partial<Preferences>) => setPreferences((previous) => ({ ...previous, ...patch }));
    // Stable, so the memoised language bars aren't drawn again with every render
    const handleCarefulChange = useCallback(
        (isCareful: boolean) => setPreferences((previous) => ({ ...previous, isCareful })),
        []
    );

    const languages = useLanguageSelection({
        source: preferences.source,
        target: preferences.target,
        onChange: update,
    });

    const shared = {
        languages,
        style,
        onStyleChange: ({ context: nextContext, ...nextStyle }: TranslationStyle) => {
            setContext(nextContext);
            update({ style: nextStyle });
        },
        onUpsell: openUpsell,
        isCareful: preferences.isCareful,
        onCarefulChange: handleCarefulChange,
    };

    return (
        <div className="translate-app flex flex-column flex-nowrap h-full lumo-bg-page">
            <PublicTopBanners showBrowserSupportNotice={isSignedIn} />
            <Header
                mode={mode}
                documentsActivity={isDocumentsShown ? undefined : documentsActivity}
                onModeChange={openMode}
                onHome={() => {
                    openMode('text');
                    setVisit((count) => count + 1);
                }}
                onPrivacy={openPrivacy}
            />
            <main className="translate-app__surface flex-1 flex flex-column flex-nowrap min-h-0">
                {mode === 'text' && <TextTranslator key={visit} {...shared} />}
                <Suspense fallback={loader}>
                    {mode === 'image' && <ImageTranslator {...shared} droppedFile={getDroppedFile('image')} />}
                </Suspense>
                {(isDocumentsShown || hasOpenedDocuments) && (
                    <div
                        hidden={!isDocumentsShown}
                        className={isDocumentsShown ? 'flex-1 flex flex-column flex-nowrap min-h-0' : undefined}
                    >
                        <Suspense fallback={isDocumentsShown ? loader : null}>
                            <DocumentTranslator
                                {...shared}
                                isShown={isDocumentsShown}
                                droppedFile={getDroppedFile('document')}
                                onActivity={setDocumentsActivity}
                            />
                        </Suspense>
                    </div>
                )}
            </main>
            <Footer onPrivacy={openPrivacy} />
            <FileDrop onFiles={handleDroppedFiles} />
            <Suspense fallback={null}>
                {onboarding && (
                    <OnboardingModal
                        open
                        onClose={() => {
                            markOnboardingSeen();
                            setOnboarding(false);
                        }}
                    />
                )}
                {privacy && <PrivacyModal open onClose={() => setPrivacy(false)} />}
                {upsellReason && <UpsellPrompt open reason={upsellReason} onClose={() => setUpsellReason(null)} />}
            </Suspense>
        </div>
    );
};
