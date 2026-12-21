import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { useUnmountSignal } from '../hooks/useBatchedPartEdits';
import { useIsWide } from '../hooks/useIsWide';
import { LayoutError } from '../layout/errors';
import type { OfficeFile } from '../layout/office/file';
import { getPlainText } from '../layout/office/paragraphs';
import { isRightToLeftLanguage } from '../layout/office/translate';
import { renderSlidePages } from '../layout/slides/pages';
import { readSlides } from '../layout/slides/slides';
import { renderWordPages } from '../layout/word/pages';
import { browserXml, readWord, translateWord } from '../layout/word/translateWord';
import type { DocumentProgress } from '../lib/documentQueue';
import { download, getTranslatedFileName } from '../lib/download';
import { isConnectionError, isUsageLimitError } from '../lib/errors';
import type { OfficeKind } from '../lib/fileKinds';
import { REST, chooseFollowedPage } from '../lib/following';
import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import { AUTO_DETECT, isSameLanguage, normalizeDetectedLanguage } from '../lib/languages';
import { createAskLumo, createLayoutRequests } from '../lib/layoutRequests';
import { createPartRequests } from '../lib/partRequests';
import type { TranslationStyle } from '../lib/translationStyle';
import { createUsage } from '../lib/usage';
import { useTier } from '../providers/TierProvider';
import { DocumentPanes } from './DocumentPanes';
import { SaveToDriveButton } from './DriveButtons';
import { EditingStatus } from './EditingStatus';
import { FileName } from './FileName';
import { OptionGroup } from './OptionGroup';
import { PartEditor, PartPopover, usePartEditor } from './PartEditor';
import { PageTurner } from './PdfBook';
import { RemoveDocumentButton } from './RemoveDocumentButton';
import type { UpsellReason } from './UpsellPrompt';
import type { WordLayout } from './WordPages';
import { WordPages } from './WordPages';
import { IconDownload, IconPen } from './icons';

import './PdfTranslation.scss';

const TYPES: Record<OfficeKind, string> = {
    word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    slides: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const READERS = { word: readWord, slides: readSlides };
const RENDERERS = { word: renderWordPages, slides: renderSlidePages };
/** The translation is drawn again at most this often while it comes in. Drawing a long file takes a while. */
const DRAFT_INTERVAL = 1000;
/** A draft waits at least this many times as long as the last one took to pack. */
const DRAFT_COST_SHARE = 5;
/** How long after a change the file is made again: changes that come together make it once */
const EDIT_DELAY = 300;
/** How often a book that follows the translation looks where to be, as the PDF one does */
const TICK = 250;
/** Characters of a paragraph that find the page it is on */
const CLUE_LENGTH = 60;

type Arrangement = 'book' | 'list';

interface Props {
    kind: OfficeKind;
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

export const WordTranslation = ({
    kind,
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
    const api = useApi();
    const { limits } = useTier();
    const [usage] = useState(() => createUsage('document'));
    const [original, setOriginal] = useState<Uint8Array<ArrayBuffer>>();
    const [draft, setDraft] = useState<Uint8Array<ArrayBuffer>>();
    const [originals, setOriginals] = useState<string[]>([]);
    const [translations, setTranslations] = useState<Record<number, string>>({});
    const [result, setResult] = useState<Blob>();
    const officeRef = useRef<OfficeFile>(undefined);
    const [editable, setEditable] = useState<{ sources: string[]; translations: string[] }>();
    const [isEditing, setEditing] = useState(false);
    /** The file can't be drawn as pages, so its text is shown */
    const [isPlain, setPlain] = useState(false);
    const isWide = useIsWide();
    const [arrangement, setArrangement] = useState<Arrangement>('book');
    const [layout, setLayout] = useState<WordLayout>();
    /** The tallest page on either side: all pages of both books lie and turn at one size */
    const [paper, setPaper] = useState(0);
    const handleLayout = (next: WordLayout) => setPaper((previous) => Math.max(previous, next.tallest));
    const [page, setPage] = useState(0);
    const [isFollowing, setFollowing] = useState(true);
    /** The paragraphs being translated now, and how much of their translations is written */
    const [working, setWorking] = useState<number[]>([]);
    const [shares, setShares] = useState<Record<number, number>>({});
    /** The page each paragraph is on, as the original's frame found them */
    const [pageOf, setPageOf] = useState<number[]>();
    const pageOfRef = useRef(pageOf);
    pageOfRef.current = pageOf;
    /** When translations last arrived on each page, or were seen being written there */
    const arrivalsRef = useRef(new Map<number, number>());
    const arriveRef = useRef((indices: number[]) => {
        const now = Date.now();
        indices.forEach((index) => {
            const number = pageOfRef.current?.[index] ?? -1;
            if (number >= 0) {
                arrivalsRef.current.set(number, now);
            }
        });
    });

    // What it was opened with: it isn't translated again when the settings change.
    const startRef = useRef({ api, limits, source, target, style, onDetected, onStatus, onUpsell });
    startRef.current = { ...startRef.current, onDetected, onStatus, onUpsell };

    useEffect(() => {
        const { api, limits, source, target, style } = startRef.current;
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const fail = (message: string) => {
            if (!controller.signal.aborted) {
                startRef.current.onStatus({ state: 'failed', message });
            }
        };

        const run = async () => {
            const data = new Uint8Array(await file.arrayBuffer());
            const word = READERS[kind](data, browserXml);
            // As much text as a text file of the plan may have
            const length = word.originals.reduce((sum, text) => sum + text.length, 0);
            if (!word.originals.length) {
                fail(c('Error').t`This document has no text to translate.`);
                return;
            }
            if (length > limits.maxDocumentBytes) {
                const limit = humanSize({ bytes: limits.maxDocumentBytes });
                fail(c('Error').t`This document has more text than your plan's ${limit} limit.`);
                return;
            }
            // The pages are drawn from the parts as they were read, within limits, and packed again: never from the file
            // itself, which the preview would unpack again without any (see `office/zip.ts`).
            const bounded = word.save({ isDraft: true });
            setOriginal(bounded);
            setDraft(bounded);
            setOriginals(word.originals);

            let drawn = 0;
            // How long to wait between drafts: longer for a file whose draft takes long to pack, so that packing takes
            // at most a fifth of the time (an assumption: the rest is left to the page and to drawing the draft).
            let interval = DRAFT_INTERVAL;
            const showDraft = () => {
                timer = undefined;
                if (!controller.signal.aborted) {
                    const started = performance.now();
                    setDraft(word.save({ isDraft: true }));
                    interval = Math.max(DRAFT_INTERVAL, (performance.now() - started) * DRAFT_COST_SHARE);
                    drawn = Date.now();
                }
            };
            /** It is in the target language already: not translated, and told as such, not as a failure */
            let isInTarget = false;

            const requests = createLayoutRequests(createAskLumo(api, controller.signal, usage), {
                source,
                target,
                style,
                isCareful,
            });
            const translated = await translateWord(word, target, requests, {
                onWorking: (indices) => {
                    if (!controller.signal.aborted) {
                        setWorking(indices);
                    }
                },
                onWriting: (index, share) => {
                    if (!controller.signal.aborted) {
                        setShares((previous) => ({ ...previous, [index]: share }));
                        arriveRef.current([index]);
                    }
                },
                onTranslations: (texts) => {
                    if (controller.signal.aborted) {
                        return;
                    }
                    setTranslations((previous) => ({ ...previous, ...texts }));
                    arriveRef.current(Object.keys(texts).map(Number));
                    timer ??= setTimeout(showDraft, Math.max(0, drawn + interval - Date.now()));
                },
                onLanguage: (detected) => {
                    const language = source === AUTO_DETECT ? normalizeDetectedLanguage(detected) : undefined;
                    if (language && isSameLanguage(language, target)) {
                        isInTarget = true;
                        return false;
                    }
                    if (language) {
                        startRef.current.onDetected(language);
                    }
                },
            });
            clearTimeout(timer);
            timer = undefined;
            if (isInTarget) {
                if (!controller.signal.aborted) {
                    startRef.current.onStatus({ state: 'inTarget', language: target });
                }
                return;
            }
            if (!controller.signal.aborted) {
                const bytes = word.save({ language: target });
                setDraft(bytes);
                setResult(new Blob([bytes], { type: TYPES[kind] }));
                officeRef.current = word;
                setEditable({
                    sources: word.paragraphs.map(({ source }) => source),
                    translations: word.paragraphs.map((_, index) => translated.translations[index] ?? ''),
                });
            }
        };

        run().catch((error) => {
            if (controller.signal.aborted) {
                return;
            }
            if (isUsageLimitError(error)) {
                startRef.current.onStatus({ state: 'limit' });
                startRef.current.onUpsell('limit');
                return;
            }
            const isLocked = error instanceof LayoutError && error.reason === 'locked';
            const lockedMessages: Record<OfficeKind, string> = {
                word: c('Error')
                    .t`This file is protected with a password, or is an old Word file. Save it as .docx without a password and try again.`,
                slides: c('Error')
                    .t`This file is protected with a password, or is an old PowerPoint file. Save it as .pptx without a password and try again.`,
            };

            if (isLocked) {
                fail(lockedMessages[kind]);
            } else {
                fail(
                    isConnectionError(error)
                        ? c('Error').t`The document couldn't be translated. Check your connection and try again.`
                        : c('Error').t`The document couldn't be translated. Try again.`
                );
            }
        });
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [file]);

    const done = Object.keys(translations).length;
    const handleError = () => setPlain(true);

    const editSignal = useUnmountSignal();
    const saveTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(saveTimerRef.current), []);
    const partRequests = useMemo(
        () =>
            createPartRequests({
                api: startRef.current.api,
                signal: editSignal,
                getUsage: () => usage,
                getSettings: () => {
                    const { source, target, style } = startRef.current;
                    return { source, target, style };
                },
                getOriginal: (index) => officeRef.current?.paragraphs[index]?.source ?? '',
                getOriginals: () => officeRef.current?.originals ?? [],
                // Paragraphs are often short: more of them around one.
                contextParts: 5,
            }),
        []
    );
    const toPlain = (index: number, text: string) => {
        const paragraph = officeRef.current?.paragraphs[index];
        return paragraph ? getPlainText(paragraph, text) : text;
    };
    const handleChange = (index: number, text: string) => {
        onEdited();
        const word = officeRef.current;
        const paragraph = word?.paragraphs[index];
        if (!word || !paragraph) {
            return;
        }
        // A paragraph is one line: what was typed on several is joined.
        const written = text.replace(/\s*\n+\s*/g, ' ');
        word.write(index, written, { isRightToLeft: isRightToLeftLanguage(target) });
        setTranslations((previous) => ({ ...previous, [index]: getPlainText(paragraph, written) }));
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            const bytes = word.save({ language: target });
            setDraft(bytes);
            setResult(new Blob([bytes], { type: TYPES[kind] }));
        }, EDIT_DELAY);
    };
    const editor = usePartEditor({
        sources: editable?.sources ?? [],
        translations: editable?.translations ?? [],
        requests: partRequests,
        onChange: handleChange,
        onUpsell: () => onUpsell('limit'),
    });

    const [activePart, setActivePart] = useState<number>();
    const anchorRef = useRef<HTMLElement | null>(null);
    // The same function each time: see `PartPopover`.
    const closePanel = useCallback(() => setActivePart(undefined), []);
    const handlePick = (index: number | undefined, anchor: HTMLElement) => {
        anchorRef.current = anchor;
        setActivePart(index);
    };
    const pageEditing =
        result && editable && !isEditing
            ? {
                  parts: editable.sources.map((_, index) => ({
                      index,
                      text: toPlain(index, editor.getCurrent(index)),
                      isEdited: editor.isEdited(index),
                      hasComment: !!editor.comments[index]?.trim(),
                  })),
                  active: activePart,
              }
            : undefined;
    useEffect(() => {
        if (result) {
            startRef.current.onStatus({ state: 'done', result, name: getTranslatedFileName(file.name, target) });
        } else {
            startRef.current.onStatus({ state: 'working', done, total: originals.length, unit: 'paragraphs' });
        }
    }, [result, done, originals.length]);

    const total = layout?.count ?? 0;
    const isBookPossible = isWide && !isPlain && layout?.isBook === true;
    const isBook = isWide && arrangement === 'book' && (layout?.isBook ?? true);
    const handleTurn = (step: 1 | -1) => {
        setFollowing(false);
        setPage((current) => Math.min(Math.max(current + step, 0), Math.max(total - 1, 0)));
    };
    const handleOpen = (number: number) => {
        setFollowing(false);
        setPage(Math.min(number, Math.max(total - 1, 0)));
    };

    // The book follows the translation where it is under way (`lib/following.ts`), and goes back to the first page at
    // the end, unless the reader turned a page. Without the pages of the paragraphs, it follows the first paragraph
    // that isn't translated yet, as the translation's frame finds it.
    const waitingIndex = result ? -1 : originals.findIndex((_, index) => translations[index] === undefined);
    const pending = waitingIndex >= 0 ? originals[waitingIndex].slice(0, CLUE_LENGTH) : undefined;
    const unfinished = new Set(
        pageOf ? originals.flatMap((_, index) => (translations[index] === undefined ? [pageOf[index]] : [])) : []
    );
    const isOpenDone = pageOf ? !unfinished.has(page) : layout?.pending !== page;
    const laterPages = pageOf ? [...unfinished].filter((number) => number > page) : [layout?.pending ?? -1];
    const next = laterPages.length ? Math.min(...laterPages) : -1;
    const clues = useMemo(() => originals.map((text) => text.slice(0, CLUE_LENGTH)), [originals]);
    const marked = result
        ? []
        : working
              .filter((index) => translations[index] === undefined)
              .map((index) => ({ text: originals[index].slice(0, CLUE_LENGTH), share: shares[index] ?? 0 }));
    const openedAtRef = useRef(Date.now());
    useEffect(() => {
        openedAtRef.current = Date.now();
    }, [page]);
    const followRef = useRef({ page, isOpenDone, next });
    followRef.current = { page, isOpenDone, next };
    const isWatching = isShown && isBook && isFollowing && !result;
    useEffect(() => {
        if (!isWatching) {
            return;
        }
        const timer = setInterval(() => {
            const { page: open, isOpenDone: isDone, next: after } = followRef.current;
            const chosen = chooseFollowedPage({
                open,
                openedAt: openedAtRef.current,
                now: Date.now(),
                arrivals: arrivalsRef.current,
                isOpenDone: isDone,
                next: after,
            });
            if (chosen !== open) {
                setPage(chosen);
            }
        }, TICK);
        return () => clearInterval(timer);
    }, [isWatching]);
    useEffect(() => {
        if (!isShown || !isBook || !isFollowing || !result) {
            return;
        }
        const timer = setTimeout(() => {
            setPage(0);
            setFollowing(false);
        }, REST);
        return () => clearTimeout(timer);
    }, [isShown, isBook, isFollowing, result]);

    useEffect(() => {
        if (!isShown || !isBook) {
            return;
        }
        const handleKeyDown = (event: KeyboardEvent) => {
            // In fields and choices, the arrow keys have a meaning of their own.
            const isInField =
                event.target instanceof Element && event.target.closest('input, textarea, select, [role]');
            if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !isInField) {
                handleTurn(event.key === 'ArrowRight' ? 1 : -1);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    });

    if (!isShown) {
        return null;
    }

    const mode = isBook ? 'book' : 'list';

    const renderText = (texts: (string | undefined)[], isTranslation: boolean) => (
        <div className="p-4 md:p-6 flex flex-column gap-3 lumo-body-medium lumo-color-glyph text-break">
            {texts.map((text, index) => (
                // Paragraphs never change places.
                // eslint-disable-next-line react/no-array-index-key
                <p key={index} className={clsx('m-0', isTranslation && !text && 'lumo-color-glyph-low')} dir="auto">
                    {text ?? originals[index]}
                </p>
            ))}
        </div>
    );

    return (
        <>
            <DocumentPanes
                overlay={
                    isBookPossible &&
                    !isEditing && (
                        <div className="translate-pdf__controls absolute flex flex-column flex-nowrap">
                            {isBook && (
                                <PageTurner
                                    page={page + 1}
                                    total={total}
                                    onTurn={handleTurn}
                                    isAnnounced={!isFollowing}
                                    compact
                                />
                            )}
                            <OptionGroup<Arrangement>
                                label={c('Label').t`Arrange the pages as`}
                                hideLabel
                                value={arrangement}
                                choices={[
                                    { value: 'book', label: c('Option').t`Book` },
                                    { value: 'list', label: c('Option').t`List` },
                                ]}
                                onChange={setArrangement}
                            />
                        </div>
                    )
                }
                body={
                    isEditing && editable ? (
                        <PartEditor editor={editor} originals={originals} toPlain={toPlain} />
                    ) : undefined
                }
                original={
                    isPlain ? (
                        renderText(originals, false)
                    ) : (
                        <WordPages
                            render={RENDERERS[kind]}
                            data={original}
                            title={c('Title').t`Original document`}
                            view={{ mode, page, paper }}
                            clues={clues}
                            onPlaces={setPageOf}
                            onLayout={handleLayout}
                            onError={handleError}
                            onTurn={handleTurn}
                            onOpen={handleOpen}
                        />
                    )
                }
                translation={
                    isPlain ? (
                        renderText(
                            originals.map((_, index) => translations[index]),
                            true
                        )
                    ) : (
                        <WordPages
                            render={RENDERERS[kind]}
                            data={draft}
                            title={c('Title').t`Translated document`}
                            view={{ mode, page, pending, working: marked, paper }}
                            onError={handleError}
                            onLayout={(next) => {
                                setLayout(next);
                                handleLayout(next);
                            }}
                            onTurn={handleTurn}
                            onOpen={handleOpen}
                            editable={pageEditing}
                            onPick={handlePick}
                        />
                    )
                }
                originalTools={<FileName name={file.name} className="lumo-body-small lumo-color-glyph-mid" />}
                translationTools={
                    <>
                        {!result && (
                            <output className="mr-auto flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid">
                                <CircleLoader size="small" className="shrink-0" />
                                {originals.length
                                    ? // translator: how much of a Word file is translated so far, e.g. "Translating: 12 of 40 paragraphs"
                                      c('Info').t`Translating: ${done} of ${originals.length} paragraphs`
                                    : c('Info').t`Reading the document…`}
                            </output>
                        )}
                        {pageEditing && !isPlain && (
                            <EditingStatus editor={editor} hint={c('Info').t`Click a paragraph to change it`} />
                        )}
                        {editable && (
                            <Button
                                size="small"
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
                            <Button size="small" onClick={onChooseFile}>
                                {c('Action').t`Another file`}
                            </Button>
                        )}
                        {result && (
                            <SaveToDriveButton
                                file={result}
                                name={getTranslatedFileName(file.name, target)}
                                onSaved={onSaved}
                            />
                        )}
                        {result ? (
                            <Button
                                color="norm"
                                size="small"
                                onClick={() => {
                                    download(result, getTranslatedFileName(file.name, target));
                                    onSaved();
                                }}
                            >
                                <IconDownload className="mr-2" />
                                {kind === 'slides'
                                    ? c('Action').t`Download PowerPoint file`
                                    : c('Action').t`Download Word file`}
                            </Button>
                        ) : (
                            <Button shape="ghost" size="small" onClick={onClose}>
                                {c('Action').t`Cancel`}
                            </Button>
                        )}
                        {result && canRemove && !isEditing && <RemoveDocumentButton size="small" onClick={onClose} />}
                    </>
                }
            />
            <PartPopover
                editor={editor}
                activeIndex={pageEditing ? activePart : undefined}
                anchorRef={anchorRef}
                toPlain={toPlain}
                onClose={closePanel}
            />
        </>
    );
};
