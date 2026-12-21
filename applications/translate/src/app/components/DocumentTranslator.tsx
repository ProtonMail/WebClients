import type { ChangeEvent, ReactNode } from 'react';
import { Fragment, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import Prompt from '@proton/components/components/prompt/Prompt';
import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { useTranslateDrive } from '../drive/TranslateDriveProvider';
import { useCare } from '../hooks/useCare';
import { useHasRoomForList } from '../hooks/useIsWide';
import type { LanguageSelection } from '../hooks/useLanguageSelection';
import { useUpgrade } from '../hooks/useUpgrade';
import { canKeepLayout } from '../layout/LayoutClient';
import type { DocumentKind, DocumentProgress, DocumentsActivity, QueuedDocument } from '../lib/documentQueue';
import {
    findNext,
    getActivity,
    getDocumentKind,
    getSettingsKey,
    hasUnsavedWork,
    isFinished,
    isKeptForChanges,
    isStarted,
    isUnsavedTranslation,
    updateDocument,
} from '../lib/documentQueue';
import { download } from '../lib/download';
import { DOCUMENT_EXTENSIONS } from '../lib/fileKinds';
import type { Language, LanguageCode } from '../lib/languages';
import { getLanguageDisplayName, isSameLanguage } from '../lib/languages';
import { TIER_LIMITS } from '../lib/tiers';
import { SETTLED_PAUSE } from '../lib/translationPause';
import type { TranslationStyle } from '../lib/translationStyle';
import { getUiLocale } from '../lib/uiLanguage';
import { zipFiles } from '../lib/zipFiles';
import { useTier } from '../providers/TierProvider';
import { DocumentPanes } from './DocumentPanes';
import { ChooseFromDriveButton } from './DriveButtons';
import { DropPanel } from './DropPanel';
import type { DroppedFile } from './FileDrop';
import { useDroppedFile } from './FileDrop';
import { FileQueue } from './FileQueue';
import { getKindLimitMessage, getLimitAction, getLimitMessage, useLimitUpsell } from './LimitNotice';
import { Notice } from './Notice';
import { SignUpPanel } from './SignUpPanel';
import { TextTranslation } from './TextTranslation';
import { TranslateWorkspace } from './TranslateWorkspace';
import type { UpsellReason } from './UpsellPrompt';
import { IconDocumentUpload, IconFile, IconHistory, IconLanguage, IconLock } from './icons';

// Each kind of file loads what shows it when one is opened: a PDF doesn't need what reads Word files, and text needs
// neither.
const PdfTranslation = lazy(() =>
    import(/* webpackChunkName: "pdf-view" */ './PdfTranslation').then((module) => ({ default: module.PdfTranslation }))
);
const WordTranslation = lazy(() =>
    import(/* webpackChunkName: "office-view" */ './WordTranslation').then((module) => ({
        default: module.WordTranslation,
    }))
);

const LimitUpsell = ({ onUpsell }: { onUpsell: (reason: UpsellReason) => void }) => {
    useLimitUpsell(onUpsell, 'documents');
    return null;
};

const UNITS = { pdf: 'pages', word: 'paragraphs', slides: 'paragraphs', text: 'parts' } as const;

interface Props {
    languages: LanguageSelection;
    style: TranslationStyle;
    onStyleChange: (style: TranslationStyle) => void;
    onUpsell: (reason: UpsellReason) => void;
    droppedFile?: DroppedFile;
    isCareful: boolean;
    onCarefulChange: (isCareful: boolean) => void;
    onActivity?: (activity: DocumentsActivity) => void;
    isShown: boolean;
}

export const DocumentTranslator = ({
    languages,
    style,
    onStyleChange,
    onUpsell: onAppUpsell,
    droppedFile,
    isShown: isModeShown,
    isCareful: isCarefulPreferred,
    onCarefulChange,
    onActivity,
}: Props) => {
    const { source, target } = languages;
    const { tier, limits } = useTier();
    // A limit reached here is the monthly allowance of documents.
    const onUpsell = useCallback(
        (reason: UpsellReason) => onAppUpsell(reason === 'limit' ? 'documentLimit' : reason),
        [onAppUpsell]
    );
    const documentLimitMessage = getKindLimitMessage(tier, 'documents');
    // Stable, so the memoised language bar isn't drawn again with every step of a translation.
    const { isCareful, care } = useCare(isCarefulPreferred, onCarefulChange, onUpsell);
    const { createNotification } = useNotifications();
    // The list of documents is beside the panes where it has room, and the switcher above them elsewhere.
    const hasRoomForList = useHasRoomForList();
    const inputRef = useRef<HTMLInputElement>(null);
    const lastIdRef = useRef(0);
    const [documents, setDocuments] = useState<QueuedDocument[]>([]);
    const [selectedId, setSelectedId] = useState<number>();
    const [discardedId, setDiscardedId] = useState<number>();
    const drive = useTranslateDrive();
    const isModeShownRef = useRef(isModeShown);
    isModeShownRef.current = isModeShown;
    const [news, setNews] = useState<ReadonlySet<number>>(new Set());
    const [notice, setNotice] = useState<{ message: string; isUpgradable?: boolean }>();
    const upgrade = useUpgrade(onUpsell);

    /** An Office file holds pictures and the like besides its text, as a PDF does. */
    const getMaxBytes = (kind: DocumentKind | undefined) =>
        kind && kind !== 'text' ? limits.maxPdfBytes : limits.maxDocumentBytes;
    /** Said as what a paid plan takes, where it takes more: a free account's limits are lower */
    const getTooLarge = (maxBytes: number) => {
        const limit = humanSize({ bytes: maxBytes, fraction: 0 });
        const paidBytes =
            maxBytes === limits.maxPdfBytes ? TIER_LIMITS.paid.maxPdfBytes : TIER_LIMITS.paid.maxDocumentBytes;
        if (tier === 'registered' && paidBytes > maxBytes) {
            const paid = humanSize({ bytes: paidBytes, fraction: 0 });
            return {
                message: c('Info')
                    .t`This file is larger than your plan's ${limit} limit. Paid plans take files of up to ${paid}.`,
                isUpgradable: true,
            };
        }
        return { message: c('Error').t`This file is larger than your plan's ${limit} limit.` };
    };

    const toDocument = (file: File): QueuedDocument => {
        const id = ++lastIdRef.current;
        const kind = getDocumentKind(file.name);
        const refuse = (message: string, isUpgradable?: boolean): QueuedDocument => ({
            id,
            file,
            kind: kind ?? 'text',
            progress: { state: 'refused', message, isUpgradable },
            isSaved: false,
        });
        if (!kind) {
            const formats = DOCUMENT_EXTENSIONS.join(', ');
            return refuse(c('Error').t`This file type isn't supported yet. Use one of: ${formats}.`);
        }
        if (kind === 'pdf' && !canKeepLayout()) {
            return refuse(c('Error').t`This browser is too old to translate PDFs. Update it and try again.`);
        }
        const maxBytes = getMaxBytes(kind);
        if (file.size > maxBytes) {
            const { message, isUpgradable } = getTooLarge(maxBytes);
            return refuse(message, isUpgradable);
        }
        // A PDF is read by its type, which a dropped file may not have.
        const taken = kind === 'pdf' ? new File([file], file.name, { type: 'application/pdf' }) : file;
        return { id, file: taken, kind, progress: { state: 'waiting' }, isSaved: false };
    };

    const addFiles = (files: File[]) => {
        if (!limits.canTranslateDocuments) {
            onUpsell('documents');
            return;
        }
        const added = files.map(toDocument);
        const isTaken = ({ progress }: QueuedDocument) => progress.state !== 'refused';
        if (!documents.length && !added.some(isTaken)) {
            const progress = added[0]?.progress;
            setNotice(
                progress?.state === 'refused'
                    ? { message: progress.message, isUpgradable: progress.isUpgradable }
                    : undefined
            );
            return;
        }
        setNotice(undefined);
        setDocuments((previous) => [...previous, ...added]);
        const shown = documents.find(({ id }) => id === selectedId) ?? documents[0];
        if (!shown || isFinished(shown)) {
            setSelectedId((added.find(isTaken) ?? added[0]).id);
        }
    };

    useEffect(() => {
        const next = findNext(documents);
        if (next) {
            setDocuments((previous) =>
                updateDocument(previous, next.id, (document) => ({
                    ...document,
                    settings: { source, target, style, isCareful },
                    progress: { state: 'working', done: 0, total: 0, unit: UNITS[document.kind] },
                }))
            );
        }
    }, [documents, source, target, style]);

    // A document that was removed or translated again has a new id, or none: what it still tells is left aside.
    const handleStatus = useCallback((id: number, progress: DocumentProgress) => {
        setDocuments((previous) =>
            updateDocument(previous, id, (document) => ({
                ...document,
                progress,
                // A translation changed by the reader is a new file: the one downloaded before isn't it.
                isSaved:
                    document.isSaved &&
                    !(
                        progress.state === 'done' &&
                        document.progress.state === 'done' &&
                        progress.result !== document.progress.result
                    ),
            }))
        );
        if (
            (progress.state === 'done' || progress.state === 'failed' || progress.state === 'inTarget') &&
            !isModeShownRef.current
        ) {
            setNews((previous) => (previous.has(id) ? previous : new Set(previous).add(id)));
        }
    }, []);
    const handleDetected = useCallback((id: number, detected: LanguageCode | undefined) => {
        setDocuments((previous) => updateDocument(previous, id, (document) => ({ ...document, detected })));
    }, []);
    const handleSaved = useCallback((id: number) => {
        setDocuments((previous) => updateDocument(previous, id, (document) => ({ ...document, isSaved: true })));
    }, []);
    const handleEdited = useCallback((id: number) => {
        setDocuments((previous) =>
            updateDocument(previous, id, (document) => (document.isEdited ? document : { ...document, isEdited: true }))
        );
    }, []);

    const removeDocument = (id: number) => {
        const index = documents.findIndex((document) => document.id === id);
        const rest = documents.filter((document) => document.id !== id);
        setDocuments(rest);
        if (id === selectedId) {
            setSelectedId((rest[index] ?? rest[index - 1])?.id);
        }
    };

    const handleRemove = (id: number) => {
        const document = documents.find((queued) => queued.id === id);

        if (document && isUnsavedTranslation(document)) {
            setDiscardedId(id);
        } else {
            removeDocument(id);
        }
    };

    const closeDiscard = () => setDiscardedId(undefined);

    const handleDiscard = () => {
        if (discardedId !== undefined) {
            removeDocument(discardedId);
        }

        closeDiscard();
    };
    const handleRestart = (id: number) => {
        const restartedId = ++lastIdRef.current;
        setDocuments((previous) =>
            updateDocument(previous, id, (document) => ({
                ...document,
                id: restartedId,
                settings: undefined,
                progress: { state: 'waiting' },
                detected: undefined,
                isSaved: false,
                // Translated afresh: the reader's changes go with the translation they were made to.
                isEdited: false,
            }))
        );
        if (id === selectedId) {
            setSelectedId(restartedId);
        }
    };
    const handleTranslateInto = (id: number, language: Language) => {
        languages.setTarget(language);
        handleRestart(id);
    };
    // For the effect that translates the shown document again
    const restartRef = useRef(handleRestart);
    restartRef.current = handleRestart;
    const handleDownload = (id: number) => {
        const progress = documents.find((document) => document.id === id)?.progress;
        if (progress?.state === 'done') {
            download(progress.result, progress.name);
            handleSaved(id);
        }
    };
    const handleDownloadAll = async () => {
        const translated = documents.flatMap(({ id, progress }) =>
            progress.state === 'done' ? [{ id, name: progress.name, content: progress.result }] : []
        );
        try {
            const archive = await zipFiles(translated);
            // translator: the name of the ZIP file with every translated document of the list, without its extension
            const name = c('Filename').t`Translations`;
            download(archive, `${name}.zip`);
            translated.forEach(({ id }) => handleSaved(id));
        } catch {
            createNotification({
                type: 'error',
                text: c('Error').t`The translations couldn't be put in one file. Download them one by one.`,
            });
        }
    };

    // What the tab of Documents shows while another mode is open. Told only when it changes, not at every page.
    useEffect(() => {
        if (isModeShown) {
            setNews((previous) => (previous.size ? new Set() : previous));
        }
    }, [isModeShown]);
    const activity = getActivity(documents, news.size);
    const activityRef = useRef(activity);
    activityRef.current = activity;
    const onActivityRef = useRef(onActivity);
    onActivityRef.current = onActivity;
    const activityKey = JSON.stringify(activity);
    useEffect(() => onActivityRef.current?.(activityRef.current), [activityKey]);

    // Nothing is stored: leaving the page asks first while a translation would be lost.
    const isUnsaved = hasUnsavedWork(documents);
    useEffect(() => {
        if (!isUnsaved) {
            return;
        }
        const handleBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isUnsaved]);

    const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (files.length) {
            addFiles(files);
        }
    };

    useDroppedFile(droppedFile, addFiles);

    const isOpen = documents.length > 0;
    const selected = documents.find((document) => document.id === selectedId) ?? documents[0];
    const handleChoose = () => (limits.canTranslateDocuments ? inputRef.current?.click() : onUpsell('documents'));

    // The document shown is translated again when the languages or the style change, after the same pause as a text,
    // so that clicking through languages translates it once. The others keep what they were translated with; those
    // still waiting take what is chosen when they start. Other languages don't lift a translation limit. Languages
    // chosen in another mode are for that mode: coming back doesn't translate the document again. Nor is one the
    // reader changed: translating it again would lose the changes.
    const selectedRef = useRef(selected);
    selectedRef.current = selected;
    const settingsKey = getSettingsKey({ source, target, style, isCareful });
    useEffect(() => {
        const shown = selectedRef.current;
        if (
            !isModeShownRef.current ||
            !shown?.settings ||
            shown.progress.state === 'limit' ||
            shown.isEdited ||
            getSettingsKey(shown.settings) === settingsKey
        ) {
            return;
        }
        const timeout = window.setTimeout(() => restartRef.current(shown.id), SETTLED_PAUSE);
        return () => window.clearTimeout(timeout);
    }, [settingsKey]);

    const renderView = ({ id, file, kind, settings }: QueuedDocument) => {
        if (!settings) {
            return null;
        }
        const isShown = isModeShown && id === selected?.id;
        const common = {
            file,
            ...settings,
            isShown,
            onStatus: (progress: DocumentProgress) => handleStatus(id, progress),
            onDetected: (language: LanguageCode | undefined) => handleDetected(id, language),
            onSaved: () => handleSaved(id),
            onEdited: () => handleEdited(id),
            onChooseFile: handleChoose,
            onClose: () => handleRemove(id),
            canRemove: documents.length === 1,
            onUpsell,
        };
        const fallback = isShown ? (
            <div className="flex-1 flex items-center justify-center">
                <CircleLoader size="medium" />
            </div>
        ) : null;
        if (kind === 'text') {
            return <TextTranslation key={id} {...common} />;
        }
        return (
            <Suspense key={id} fallback={fallback}>
                {kind === 'pdf' ? <PdfTranslation {...common} /> : <WordTranslation {...common} kind={kind} />}
            </Suspense>
        );
    };

    const renderPanel = ({ id, file, kind, progress }: QueuedDocument) => {
        const uiLocale = getUiLocale();
        const remove = (
            <Button shape="ghost" onClick={() => handleRemove(id)}>
                {c('Action').t`Remove`}
            </Button>
        );
        // With one document there is no list, which has Add.
        const another = documents.length === 1 && (
            <Button shape="ghost" onClick={handleChoose}>
                {c('Action').t`Another file`}
            </Button>
        );
        let card: ReactNode = null;
        if (progress.state === 'waiting') {
            card = (
                <DropPanel
                    icon={<IconHistory size={12} />}
                    caption={file.name}
                    title={c('Title').t`Waiting for its turn`}
                    description={c('Info').t`This document is translated after the ones before it.`}
                >
                    <div className="flex flex-wrap justify-center gap-2">{remove}</div>
                </DropPanel>
            );
        } else if (progress.state === 'inTarget') {
            const languageName = getLanguageDisplayName(progress.language, uiLocale);
            const choices = languages.quick.target.filter((language) => !isSameLanguage(language, progress.language));
            card = (
                <DropPanel
                    icon={<IconLanguage size={12} />}
                    caption={file.name}
                    title={
                        kind === 'slides'
                            ? // translator: a presentation isn't translated into the language it is in, e.g. "This presentation is already in English"
                              c('Title').t`This presentation is already in ${languageName}`
                            : // translator: a document isn't translated into the language it is in, e.g. "This document is already in English"
                              c('Title').t`This document is already in ${languageName}`
                    }
                    description={c('Info').t`Choose a language to translate it into.`}
                >
                    <div className="flex flex-column flex-nowrap items-center gap-4">
                        <fieldset className="flex flex-wrap justify-center gap-2 m-0 p-0 border-none">
                            <legend className="sr-only">{c('Label').t`Translate into`}</legend>
                            {choices.map((language) => (
                                <Button
                                    key={language}
                                    shape="outline"
                                    color="norm"
                                    onClick={() => handleTranslateInto(id, language)}
                                >
                                    {getLanguageDisplayName(language, uiLocale)}
                                </Button>
                            ))}
                        </fieldset>
                        <div className="flex flex-wrap justify-center gap-2">
                            {remove}
                            {another}
                        </div>
                    </div>
                </DropPanel>
            );
        } else if (progress.state === 'limit') {
            card = (
                <DropPanel
                    icon={<IconLock size={12} />}
                    caption={file.name}
                    title={c('Title').t`Translation limit reached`}
                    description={documentLimitMessage ?? getLimitMessage(tier)}
                    isAlert
                >
                    <LimitUpsell onUpsell={onUpsell} />
                    <div className="flex flex-wrap justify-center gap-2">
                        <Button color="norm" onClick={() => onUpsell('documentLimit')}>
                            {documentLimitMessage ? c('Action').t`Upgrade` : getLimitAction(tier)}
                        </Button>
                        <Button onClick={() => handleRestart(id)}>{c('Action').t`Try again`}</Button>
                        {remove}
                    </div>
                </DropPanel>
            );
        } else if (progress.state === 'failed' || progress.state === 'refused') {
            const isFailed = progress.state === 'failed';
            const isUpgradable = progress.state === 'refused' && progress.isUpgradable === true;
            let title = isUpgradable
                ? c('Title').t`Translate larger files`
                : c('Title').t`This file can't be translated`;
            if (isFailed) {
                title =
                    kind === 'slides'
                        ? c('Title').t`This presentation couldn't be translated`
                        : c('Title').t`This document couldn't be translated`;
            }
            card = (
                <DropPanel
                    icon={<IconFile size={12} />}
                    caption={file.name}
                    title={title}
                    description={progress.message}
                    isAlert
                >
                    <div className="flex flex-wrap justify-center gap-2">
                        {isFailed && (
                            <Button color="norm" onClick={() => handleRestart(id)}>
                                {c('Action').t`Try again`}
                            </Button>
                        )}
                        {isUpgradable && (
                            <Button color="norm" onClick={() => upgrade('documents')}>
                                {c('Action').t`Upgrade`}
                            </Button>
                        )}
                        {remove}
                        {another}
                    </div>
                </DropPanel>
            );
        }
        return (
            <Fragment key={id}>
                <DocumentPanes original={null} translation={null} originalTools={null} translationTools={null} />
                {card}
            </Fragment>
        );
    };

    const list = documents.length > 1 && (
        <FileQueue
            documents={documents}
            selectedId={selected?.id}
            isWide={hasRoomForList}
            onSelect={setSelectedId}
            onRemove={handleRemove}
            onDownload={handleDownload}
            onDownloadAll={handleDownloadAll}
            onAdd={handleChoose}
        />
    );

    return (
        <TranslateWorkspace
            languages={languages}
            detectedLanguage={selected?.detected}
            style={style}
            onStyleChange={onStyleChange}
            care={care}
            split
            aside={hasRoomForList ? list : undefined}
        >
            <div className="relative flex-1 flex flex-column flex-nowrap min-w-0 min-h-0">
                <input
                    ref={inputRef}
                    type="file"
                    multiple
                    accept={DOCUMENT_EXTENSIONS.join(',')}
                    className="sr-only"
                    onChange={handleInput}
                />
                {!hasRoomForList && list}
                {isOpen &&
                    selected &&
                    isModeShown &&
                    isKeptForChanges(selected, { source, target, style, isCareful }) && (
                        <output className="flex flex-wrap items-center gap-2 px-4 md:px-6 py-2 border-bottom lumo-border lumo-body-small lumo-color-glyph">
                            <span className="flex-1">
                                {c('Info')
                                    .t`You changed this translation, so it isn't translated again with what you chose. Translating it again loses your changes.`}
                            </span>
                            <Button size="small" onClick={() => handleRestart(selected.id)}>
                                {c('Action').t`Translate again`}
                            </Button>
                        </output>
                    )}
                {isOpen ? (
                    <div className="relative flex-1 flex flex-column flex-nowrap min-w-0 min-h-0">
                        {documents.map((document) => (isStarted(document) ? renderView(document) : null))}
                        {selected && !isStarted(selected) && renderPanel(selected)}
                    </div>
                ) : (
                    <>
                        <DocumentPanes
                            original={null}
                            translation={null}
                            originalTools={null}
                            translationTools={null}
                        />
                        {limits.canTranslateDocuments ? (
                            <DropPanel
                                icon={<IconDocumentUpload size={12} />}
                                title={c('Title').t`Translate a document`}
                                description={c('Info')
                                    .t`Drop documents here, or choose them from your files. PDF, DOCX, PPTX, TXT, Markdown, subtitles, or CSV.`}
                            >
                                <div className="flex flex-wrap justify-center gap-2">
                                    <Button color="norm" size="large" onClick={handleChoose}>
                                        {c('Action').t`Browse your files`}
                                    </Button>
                                    <ChooseFromDriveButton
                                        accept={DOCUMENT_EXTENSIONS}
                                        getMaxBytes={(name) => getMaxBytes(getDocumentKind(name))}
                                        onFile={(file) => addFiles([file])}
                                        onTooLarge={(maxBytes) => setNotice(getTooLarge(maxBytes))}
                                    />
                                </div>
                                {notice && (
                                    <div className="text-left">
                                        <Notice
                                            tone={notice.isUpgradable ? 'upsell' : 'problem'}
                                            title={
                                                notice.isUpgradable
                                                    ? c('Title').t`Translate larger files`
                                                    : c('Title').t`This file can't be translated`
                                            }
                                            actions={
                                                notice.isUpgradable && (
                                                    <Button
                                                        color="norm"
                                                        size="small"
                                                        onClick={() => upgrade('documents')}
                                                    >
                                                        {c('Action').t`Upgrade`}
                                                    </Button>
                                                )
                                            }
                                        >
                                            {notice.message}
                                        </Notice>
                                    </div>
                                )}
                            </DropPanel>
                        ) : (
                            <SignUpPanel
                                feature="documents"
                                title={c('Title').t`Translate a document`}
                                icon={<IconLock size={12} />}
                                onShowPlans={() => onUpsell('documents')}
                            />
                        )}
                    </>
                )}
            </div>
            <Prompt
                open={discardedId !== undefined}
                onClose={closeDiscard}
                title={c('Title').t`Discard this translation?`}
                buttons={[
                    <Button color="danger" onClick={handleDiscard}>
                        {c('Action').t`Discard`}
                    </Button>,
                    <Button onClick={closeDiscard}>{c('Action').t`Cancel`}</Button>,
                ]}
            >
                {drive
                    ? c('Info').t`It wasn't downloaded or saved to ${DRIVE_SHORT_APP_NAME}, and will be lost.`
                    : c('Info').t`It wasn't downloaded, and will be lost.`}
            </Prompt>
        </TranslateWorkspace>
    );
};
