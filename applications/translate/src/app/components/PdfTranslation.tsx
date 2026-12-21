import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { c, msgid } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Progress } from '@proton/atoms/Progress/Progress';

import { useBatchedPartEdits } from '../hooks/useBatchedPartEdits';
import { useIsWide } from '../hooks/useIsWide';
import { useLayoutTranslation } from '../hooks/useLayoutTranslation';
import { useUpgrade } from '../hooks/useUpgrade';
import type { LayoutErrorReason } from '../layout/errors';
import type { PdfVersion } from '../layout/messages';
import type { PdfPart } from '../layout/pdf/translatePdf';
import type { DocumentProgress } from '../lib/documentQueue';
import { download, getTranslatedFileName } from '../lib/download';
import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import { normalizeDetectedLanguage } from '../lib/languages';
import { createPartRequests } from '../lib/partRequests';
import type { Arrangement } from '../lib/pdfArrangement';
import { loadArrangement, saveArrangement } from '../lib/pdfArrangement';
import { TIER_LIMITS } from '../lib/tiers';
import type { TranslationStyle } from '../lib/translationStyle';
import { useTier } from '../providers/TierProvider';
import { DocumentPanes } from './DocumentPanes';
import { SaveToDriveButton } from './DriveButtons';
import { EditingStatus } from './EditingStatus';
import { FileName } from './FileName';
import { LimitNotice } from './LimitNotice';
import { Notice } from './Notice';
import { OptionGroup } from './OptionGroup';
import { PartEditor, PartPopover, usePartEditor } from './PartEditor';
import type { PdfBookHandle } from './PdfBook';
import { PageTurner, PdfBook, canBeBook } from './PdfBook';
import { PdfLayout } from './PdfLayout';
import type { PageEditing, PagePart } from './PdfPage';
import { RemoveDocumentButton } from './RemoveDocumentButton';
import type { UpsellReason } from './UpsellPrompt';
import { IconDownload, IconPen } from './icons';

/** How long after a change the PDF is made again: changes that come together make it once */
const EDIT_DELAY = 400;
/** A translation as it reads, without the tags of its styles */
const toPlain = (text: string) => text.replace(/<\/?x\d+>/g, '');
/** Characters of a paragraph's translation that name it on the page */
const LABEL_LENGTH = 60;

import './PdfTranslation.scss';

interface Props {
    file: File;
    source: SourceLanguage;
    target: Language;
    style: TranslationStyle;
    /** The model reasons before it translates: slower, with fewer mistakes of meaning */
    isCareful: boolean;
    onChooseFile: () => void;
    onDetected: (language: LanguageCode | undefined) => void;
    onClose: () => void;
    canRemove: boolean;
    onUpsell: (reason: UpsellReason) => void;
    /** Whether it is the document on screen. Another one is translated all the same, and shows nothing. */
    isShown: boolean;
    onStatus: (progress: DocumentProgress) => void;
    onSaved: () => void;
    onEdited: () => void;
}

export const PdfTranslation = ({
    file,
    source,
    target,
    style,
    isCareful,
    onChooseFile,
    onDetected,
    onClose,
    canRemove,
    onUpsell,
    isShown,
    onStatus,
    onSaved,
    onEdited,
}: Props) => {
    const { tier, limits } = useTier();
    const upgrade = useUpgrade(onUpsell);
    const { maxPdfPages } = limits;
    const isWide = useIsWide();
    const [bookPage, setBookPage] = useState(0);
    const [isPageChosen, setIsPageChosen] = useState(false);
    const bookRef = useRef<PdfBookHandle>(null);
    const [view, setView] = useState<PdfVersion>('translated');
    const [arrangement, setArrangement] = useState<Arrangement>(loadArrangement);

    const { clientRef, edit, getUsage, ...state } = useLayoutTranslation({
        file,
        source,
        target,
        style,
        isCareful,
        maxPdfPages,
    });
    const { status, progress, pages, pdf } = state;

    const getErrorMessage = (reason?: LayoutErrorReason) => {
        switch (reason) {
            case 'locked':
                return c('Error').t`This PDF is protected with a password. Remove the password and try again.`;
            case 'damaged':
                return c('Error').t`This PDF is damaged and can't be opened.`;
            case 'tooManyPages':
                return c('Error').ngettext(
                    msgid`This PDF has more pages than your plan's limit of ${maxPdfPages} page.`,
                    `This PDF has more pages than your plan's limit of ${maxPdfPages} pages.`,
                    maxPdfPages
                );
            case 'tooMuchText':
                return c('Error')
                    .t`This PDF has more text than can be translated at once. Split it into smaller files and try again.`;
            case 'notResponding':
                return c('Error').t`This PDF took too long to translate and was stopped.`;
            default:
                return state.isOffline
                    ? c('Error').t`The document couldn't be translated. Check your connection and try again.`
                    : c('Error').t`The document couldn't be translated. Try again.`;
        }
    };

    const language = pdf?.language;
    const onDetectedRef = useRef(onDetected);
    onDetectedRef.current = onDetected;
    useEffect(() => {
        onDetectedRef.current(language ? normalizeDetectedLanguage(language) : undefined);
    }, [language]);

    const fileName = getTranslatedFileName(file.name, target);
    const total = pages?.length ?? 0;
    const done = pages?.filter((page) => page.isFinished).length ?? 0;

    const getProgressText = () => {
        if (!pages) {
            return c('Info').t`Reading the PDF…`;
        }
        // translator: how many pages of a PDF are translated so far, e.g. "Translating: 3 of 12 pages"
        return total > 1 ? c('Info').t`Translating: ${done} of ${total} pages` : c('Info').t`Translating…`;
    };

    const renderNotice = () => {
        if (!pdf) {
            return null;
        }
        if (!pdf.hasChanged) {
            return c('Info').t`Nothing to translate: the text is already in this language, or there is none.`;
        }
        return pdf.asPictures
            ? c('Info').t`In this language, pages are saved as images: their text can't be selected.`
            : null;
    };
    const notice = renderNotice();

    const isBookPossible = pages !== undefined && canBeBook(pages);
    const isBook = isBookPossible && arrangement === 'book';
    // A book that opens again, or for another file, starts from its first page.
    useEffect(() => {
        if (!isBook) {
            setBookPage(0);
        }
    }, [isBook]);

    const errorMessage = status === 'error' ? getErrorMessage(state.reason) : undefined;
    const onStatusRef = useRef(onStatus);
    onStatusRef.current = onStatus;
    useEffect(() => {
        if (status === 'done' && pdf) {
            onStatusRef.current({ state: 'done', result: pdf.blob, name: fileName });
        } else if (status === 'limit') {
            onStatusRef.current({ state: 'limit' });
        } else if (errorMessage) {
            onStatusRef.current({ state: 'failed', message: errorMessage });
        } else {
            onStatusRef.current({ state: 'working', done, total, unit: 'pages' });
        }
    }, [status, pdf, fileName, errorMessage, done, total]);

    const api = useApi();
    const [isEditing, setEditing] = useState(false);
    const edits = useBatchedPartEdits(edit, EDIT_DELAY);
    const partsRef = useRef<PdfPart[]>(undefined);
    if (!partsRef.current && pdf?.parts?.length) {
        partsRef.current = pdf.parts;
    }
    const parts = partsRef.current;
    const partRequests = useMemo(
        () =>
            createPartRequests({
                api,
                signal: edits.signal,
                getUsage,
                getSettings: () => ({ source, target, style }),
                getOriginal: (index) => partsRef.current?.[index]?.source ?? '',
                getOriginals: () => (partsRef.current ?? []).map(({ source: text }) => toPlain(text)),
            }),
        []
    );
    const handleChange = (index: number, text: string) => {
        onEdited();
        const part = partsRef.current?.[index];
        if (part) {
            edits.queue(part.id, text);
        }
    };
    const editor = usePartEditor({
        sources: parts?.map(({ source: text }) => text) ?? [],
        translations: parts?.map(({ target: text }) => text) ?? [],
        requests: partRequests,
        onChange: handleChange,
        onUpsell: () => onUpsell('limit'),
    });
    const [activePart, setActivePart] = useState<number>();
    const anchorRef = useRef<HTMLElement | null>(null);
    const placesOfPage = useMemo(() => {
        const places = new Map<number, Omit<PagePart, 'label'>[]>();
        parts?.forEach(({ places: own }, index) =>
            own.forEach(({ page, rect }) => places.set(page, [...(places.get(page) ?? []), { index, rect }]))
        );
        return places;
    }, [parts]);
    const pageEditing: PageEditing | undefined =
        status === 'done' && parts && !isEditing
            ? {
                  getParts: (page) =>
                      (placesOfPage.get(page) ?? []).map((place) => ({
                          ...place,
                          label: toPlain(editor.getCurrent(place.index)).slice(0, LABEL_LENGTH),
                      })),
                  activeIndex: activePart,
                  isEdited: editor.isEdited,
                  hasComment: (index) => !!editor.comments[index]?.trim(),
                  onPick: (index, anchor) => {
                      anchorRef.current = anchor;
                      setActivePart(index);
                  },
              }
            : undefined;
    // The same function each time: the panel listens for clicks outside it again whenever it changes, and a click that
    // comes while it does is missed, as when typed text is saved as the reader clicks away.
    const closePanel = useCallback(() => setActivePart(undefined), []);
    const partPanel = (
        <PartPopover
            editor={editor}
            activeIndex={parts && activePart !== undefined && parts[activePart] ? activePart : undefined}
            anchorRef={anchorRef}
            toPlain={(_, text) => toPlain(text)}
            onClose={closePanel}
        />
    );
    const editorView = parts && (
        <PartEditor
            editor={editor}
            originals={parts.map(({ source: text }) => toPlain(text))}
            toPlain={(_, text) => toPlain(text)}
        />
    );

    if (!isShown) {
        return null;
    }

    if (status === 'limit' || status === 'error') {
        const paidPages = TIER_LIMITS.paid.maxPdfPages;
        const another = (
            <>
                {canRemove && (
                    <Button shape="ghost" size="small" onClick={onClose}>
                        {c('Action').t`Remove`}
                    </Button>
                )}
                <Button size="small" onClick={onChooseFile}>
                    {c('Action').t`Another file`}
                </Button>
            </>
        );
        return (
            <div
                className="flex flex-column flex-nowrap items-start gap-4 w-full max-w-custom mx-auto p-4 md:p-6"
                style={{ '--max-w-custom': '48rem' }}
            >
                {status === 'limit' && (
                    <>
                        <LimitNotice onUpsell={onUpsell} kind="documents" />
                        <div className="flex flex-wrap gap-2">{another}</div>
                    </>
                )}
                {status === 'error' &&
                    // A paid plan takes longer PDFs than a free account: the page limit is an offer there.
                    (state.reason === 'tooManyPages' && tier === 'registered' ? (
                        <Notice
                            tone="upsell"
                            title={c('Title').t`Translate longer PDFs`}
                            actions={
                                <>
                                    <Button color="norm" size="small" onClick={() => upgrade('documents')}>
                                        {c('Action').t`Upgrade`}
                                    </Button>
                                    {another}
                                </>
                            }
                        >
                            {c('Info').ngettext(
                                msgid`This PDF has more pages than your plan's limit of ${maxPdfPages} page. Paid plans translate PDFs of up to ${paidPages} pages.`,
                                `This PDF has more pages than your plan's limit of ${maxPdfPages} pages. Paid plans translate PDFs of up to ${paidPages} pages.`,
                                maxPdfPages
                            )}
                        </Notice>
                    ) : (
                        <Notice tone="problem" title={c('Title').t`This PDF couldn't be translated`} actions={another}>
                            {getErrorMessage(state.reason)}
                        </Notice>
                    ))}
            </div>
        );
    }

    const renderPages = (version: PdfVersion, bare = false, book?: Partial<Parameters<typeof PdfBook>[0]>) => {
        if (!pages) {
            return null;
        }
        const editing = version === 'translated' ? pageEditing : undefined;
        return isBook ? (
            <PdfBook state={state} version={version} clientRef={clientRef} bare={bare} editing={editing} {...book} />
        ) : (
            <PdfLayout state={state} version={version} clientRef={clientRef} bare={bare} editing={editing} />
        );
    };

    const renderActions = (size: 'small' | 'medium') => (
        <>
            {edits.isUpdating && (
                <output className="mr-auto flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid">
                    <CircleLoader size="small" className="shrink-0" />
                    {c('Info').t`Putting the changes in the PDF…`}
                </output>
            )}
            {!edits.isUpdating && edits.hasError && (
                <p className="mr-auto m-0 lumo-body-small lumo-color-signal-danger" role="alert">
                    {c('Error').t`The last changes couldn't be put in the PDF.`}
                </p>
            )}
            {!edits.isUpdating && !edits.hasError && pdf && parts && !isEditing && (
                <EditingStatus editor={editor} hint={c('Info').t`Click a paragraph to change it`} />
            )}
            {pdf && parts && (
                <Button
                    size={size}
                    shape={isEditing ? 'solid' : 'outline'}
                    aria-pressed={isEditing}
                    onClick={() => {
                        closePanel();
                        setEditing((previous) => !previous);
                    }}
                >
                    {!isEditing && <IconPen className="mr-2" />}
                    {isEditing ? c('Action').t`Done` : c('Action').t`All parts`}
                </Button>
            )}
            {!isEditing && (
                <Button size={size} onClick={onChooseFile}>
                    {c('Action').t`Another file`}
                </Button>
            )}
            {pdf && <SaveToDriveButton file={pdf.blob} name={fileName} size={size} onSaved={onSaved} />}
            {pdf ? (
                <Button
                    color="norm"
                    size={size}
                    // The file with the last changes is still being made.
                    disabled={edits.isUpdating}
                    onClick={() => {
                        download(pdf.blob, fileName);
                        onSaved();
                    }}
                >
                    <IconDownload className="mr-2" />
                    {c('Action').t`Download PDF`}
                </Button>
            ) : (
                <Button shape="ghost" size={size} onClick={onClose}>
                    {c('Action').t`Cancel`}
                </Button>
            )}
            {pdf && canRemove && !isEditing && <RemoveDocumentButton size={size} onClick={onClose} />}
        </>
    );

    const arrangementChoice = isBookPossible && (
        <OptionGroup<Arrangement>
            label={c('Label').t`Arrange the pages as`}
            hideLabel
            value={arrangement}
            choices={[
                { value: 'book', label: c('Option').t`Book` },
                { value: 'list', label: c('Option').t`List` },
            ]}
            onChange={(value) => {
                setArrangement(value);
                // Saved only when chosen: a PDF that can't be a book leaves the choice as it was.
                saveArrangement(value);
            }}
        />
    );

    if (isWide) {
        return (
            <>
                <DocumentPanes
                    body={isEditing ? editorView : undefined}
                    overlay={
                        arrangementChoice &&
                        !isEditing && (
                            <div className="translate-pdf__controls absolute flex flex-column flex-nowrap">
                                {isBook && pages && (
                                    <PageTurner
                                        page={bookPage + 1}
                                        total={pages.length}
                                        onTurn={(step) => bookRef.current?.turn(step)}
                                        isAnnounced={isPageChosen}
                                        compact
                                    />
                                )}
                                {arrangementChoice}
                            </div>
                        )
                    }
                    original={renderPages('original', true, { follows: bookPage })}
                    translation={renderPages('translated', true, {
                        handle: bookRef,
                        onPage: (page, isChosen) => {
                            setBookPage(page);
                            setIsPageChosen(isChosen);
                        },
                    })}
                    originalTools={<FileName name={file.name} className="lumo-body-small lumo-color-glyph-mid" />}
                    translationTools={
                        <>
                            {!pdf && (
                                <output className="mr-auto flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid text-nowrap">
                                    <CircleLoader size="small" className="shrink-0" />
                                    {getProgressText()}
                                    <span className="translate-pdf__progress" aria-hidden="true">
                                        <Progress value={progress?.done ?? 0} max={progress?.total ?? 1} />
                                    </span>
                                </output>
                            )}
                            {notice && (
                                <p className="translate-pdf__notice m-0 mr-auto lumo-body-small lumo-color-glyph-mid">
                                    {notice}
                                </p>
                            )}
                            {renderActions('small')}
                        </>
                    }
                />
                {partPanel}
            </>
        );
    }

    if (isEditing && editorView) {
        return (
            <div className="flex-1 flex flex-column flex-nowrap min-h-0">
                {editorView}
                <div className="flex flex-wrap items-center justify-end gap-2 p-3 border-top lumo-border">
                    {renderActions('medium')}
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 min-h-0 overflow-auto">
            <div
                className="flex flex-column flex-nowrap gap-4 w-full max-w-custom mx-auto p-4"
                style={{ '--max-w-custom': '48rem' }}
            >
                <div className="flex flex-wrap items-center gap-2">
                    {/* The name has a line of its own: beside the buttons, little of it would show. */}
                    <span className="w-full lumo-label-large lumo-color-glyph text-ellipsis">{fileName}</span>
                    {renderActions('medium')}
                </div>

                {!pdf && (
                    <output className="flex flex-column flex-nowrap gap-2 lumo-body-small lumo-color-glyph-mid">
                        <span className="flex items-center gap-2">
                            <CircleLoader size="small" />
                            {getProgressText()}
                        </span>
                        <Progress value={progress?.done ?? 0} max={progress?.total ?? 1} aria-hidden="true" />
                    </output>
                )}
                {notice && <p className="m-0 lumo-body-small lumo-color-glyph-mid">{notice}</p>}

                {pages && (
                    <div className="flex flex-wrap items-center gap-2">
                        <OptionGroup<PdfVersion>
                            label={c('Label').t`Show`}
                            hideLabel
                            value={view}
                            choices={[
                                { value: 'translated', label: c('Option').t`Translation` },
                                { value: 'original', label: c('Option').t`Original` },
                            ]}
                            onChange={setView}
                            className="translate-layout__views"
                        />
                        {arrangementChoice}
                    </div>
                )}
                {renderPages(view)}
            </div>
            {partPanel}
        </div>
    );
};
