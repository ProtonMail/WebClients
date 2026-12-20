import type { FormEvent, ReactNode, RefObject } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Progress } from '@proton/atoms/Progress/Progress';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';

import { isUsageLimitError } from '../lib/errors';
import type { DocumentComments } from '../lib/revisions';
import { OptionGroup } from './OptionGroup';
import { IconChevronLeft, IconChevronRight, IconSparkle, IconX } from './icons';

import './PartEditor.scss';

export interface PartRequests {
    findAlternatives: (index: number, translation: string) => Promise<string[]>;
    /** Returns how many parts changed. */
    applyComments: (
        comments: DocumentComments,
        onChanges: (changes: Record<number, string>) => void,
        onProgress: (done: number, total: number) => void
    ) => Promise<number>;
}

interface Options {
    /** The originals of the parts, as they are written: with the format's tags */
    sources: string[];
    /** The translations the document was made with, written the same way */
    translations: string[];
    requests: PartRequests;
    onChange: (index: number, translation: string) => void;
    onUpsell: () => void;
    /**
     * Changes when another translation is edited with the same editor, such as the next image: what was changed in the
     * last one is forgotten.
     */
    generation?: number;
}

export type PartMode = 'edit' | 'request';

export const usePartEditor = ({ sources, translations, requests, onChange, onUpsell, generation = 0 }: Options) => {
    // Every translation each part had, and the one chosen: changed by several answers at once, so kept as they are
    // and drawn again after each change.
    const versionsRef = useRef<Record<number, string[]>>({});
    const chosenRef = useRef<Record<number, number>>({});
    const [, setRevision] = useState(0);
    const redraw = () => setRevision((revision) => revision + 1);
    const [comments, setComments] = useState<Record<number, string>>({});
    // The comment being written in the part that is open: kept once it is saved, or the part is closed, but counted and
    // applied with the others already, so that "Apply" can be clicked while it is written.
    const [draft, setDraft] = useState<{ index: number; comment: string }>();
    const withDraft = draft ? { ...comments, [draft.index]: draft.comment } : comments;
    const [documentComments, setDocumentComments] = useState<string[]>([]);
    const [alternatives, setAlternatives] = useState<Record<number, string[]>>({});
    const [seeking, setSeeking] = useState<number>();
    const [applying, setApplying] = useState<{ done: number; total: number }>();
    /** How many parts the last comments changed */
    const [changed, setChanged] = useState<number>();
    const [error, setError] = useState<{ index?: number; message: string }>();
    const [mode, setMode] = useState<PartMode>('edit');
    const translationsRef = useRef(translations);
    translationsRef.current = translations;

    const generationRef = useRef(generation);
    useEffect(() => {
        if (generationRef.current === generation) {
            return;
        }
        generationRef.current = generation;
        versionsRef.current = {};
        chosenRef.current = {};
        setComments({});
        setDraft(undefined);
        setDocumentComments([]);
        setAlternatives({});
        setChanged(undefined);
        setError(undefined);
    }, [generation]);

    const getVersions = (index: number) => versionsRef.current[index] ?? [translationsRef.current[index] ?? ''];
    const getChosen = (index: number) => chosenRef.current[index] ?? 0;
    const getCurrent = (index: number) => getVersions(index)[getChosen(index)];

    const addVersion = (index: number, text: string) => {
        if (text === getCurrent(index)) {
            return;
        }
        const list = [...getVersions(index), text];
        versionsRef.current = { ...versionsRef.current, [index]: list };
        chosenRef.current = { ...chosenRef.current, [index]: list.length - 1 };
        redraw();
        onChange(index, text);
    };

    const fail = (caught: unknown, index?: number) => {
        if (isUsageLimitError(caught)) {
            onUpsell();
        }
        setError({ index, message: c('Error').t`There was no answer. Try again.` });
    };

    return {
        sources,
        mode,
        setMode,
        getCurrent,
        getCount: (index: number) => getVersions(index).length,
        getChosen,
        isEdited: (index: number) => getChosen(index) > 0,
        comments,
        documentComments,
        alternatives,
        seeking,
        applying,
        changed,
        error,
        commentCount: Object.values(withDraft).filter((comment) => comment.trim()).length + documentComments.length,
        addVersion,
        step: (index: number, by: number) => {
            const at = Math.min(Math.max(0, getChosen(index) + by), getVersions(index).length - 1);
            if (at !== getChosen(index)) {
                chosenRef.current = { ...chosenRef.current, [index]: at };
                redraw();
                onChange(index, getVersions(index)[at]);
            }
        },
        setComment: (index: number, comment: string) => setComments((previous) => ({ ...previous, [index]: comment })),
        setDraft: (index: number, comment: string) => setDraft({ index, comment }),
        clearDraft: () => setDraft(undefined),
        addDocumentComment: (comment: string) => setDocumentComments((previous) => [...previous, comment]),
        removeDocumentComment: (at: number) =>
            setDocumentComments((previous) => previous.filter((_, index) => index !== at)),
        findAlternatives: async (index: number) => {
            setSeeking(index);
            setError(undefined);
            try {
                const found = await requests.findAlternatives(index, getCurrent(index));
                setAlternatives((previous) => ({ ...previous, [index]: found }));
            } catch (caught) {
                fail(caught, index);
            } finally {
                setSeeking(undefined);
            }
        },
        applyComments: async () => {
            setError(undefined);
            setChanged(undefined);
            setApplying({ done: 0, total: 0 });
            try {
                const count = await requests.applyComments(
                    {
                        originals: sources,
                        translations: sources.map((_, index) => getCurrent(index)),
                        parts: withDraft,
                        document: documentComments,
                    },
                    (changes) => Object.entries(changes).forEach(([index, text]) => addVersion(Number(index), text)),
                    (done, total) => setApplying({ done, total })
                );
                setComments({});
                setDraft(undefined);
                setDocumentComments([]);
                setChanged(count);
            } catch (caught) {
                fail(caught);
            } finally {
                setApplying(undefined);
            }
        },
    };
};

type PartEditorState = ReturnType<typeof usePartEditor>;

interface Props {
    editor: PartEditorState;
    /** The originals as they read */
    originals: string[];
    toPlain: (index: number, text: string) => string;
}

const useFittedHeight = (value: string) => {
    const ref = useRef<HTMLTextAreaElement>(null);
    useLayoutEffect(() => {
        const field = ref.current;
        if (field) {
            field.style.blockSize = 'auto';
            field.style.blockSize = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
        }
    }, [value]);
    return ref;
};

const OpenPart = ({
    editor,
    index,
    toPlain,
    aside,
    showsTranslation = false,
    onDone,
}: {
    editor: PartEditorState;
    index: number;
    toPlain: Props['toPlain'];
    aside?: ReactNode;
    showsTranslation?: boolean;
    onDone: () => void;
}) => {
    const current = toPlain(index, editor.getCurrent(index));
    const [text, setText] = useState(current);
    const [shown, setShown] = useState(current);
    // What was typed last, as it is typed: the panel can close before it is drawn, as when Escape follows at once.
    const typedRef = useRef(current);
    // A translation chosen another way, such as an alternative, takes the place of what was typed.
    if (current !== shown) {
        setShown(current);
        setText(current);
        typedRef.current = current;
    }
    const [comment, setComment] = useState(editor.comments[index] ?? '');
    const commentTypedRef = useRef(comment);
    const { mode } = editor;
    const fieldRef = useFittedHeight(mode === 'edit' ? text : '');
    const commentRef = useFittedHeight(mode === 'request' ? comment : '');
    const total = editor.getCount(index);
    const position = editor.getChosen(index) + 1;
    const found = editor.alternatives[index];
    const isSeeking = editor.seeking === index;
    const save = () => {
        const typed = typedRef.current.trim();
        // Only what was typed: the space around a part, such as the line break at the end of a text file, isn't.
        if (typed && typed !== current.trim()) {
            editor.addVersion(index, typed);
        }
        if (commentTypedRef.current !== (editor.comments[index] ?? '')) {
            editor.setComment(index, commentTypedRef.current);
        }
        editor.clearDraft();
    };
    const saveRef = useRef(save);
    saveRef.current = save;
    useEffect(() => () => saveRef.current(), []);
    const saveButton = (
        <Button
            size="small"
            color="norm"
            onClick={() => {
                save();
                onDone();
            }}
        >
            {c('Action').t`Save`}
        </Button>
    );

    return (
        <div className="flex flex-column flex-nowrap gap-3">
            <div className="flex flex-nowrap items-center gap-2">
                <OptionGroup<PartMode>
                    label={c('Label').t`How to change it`}
                    hideLabel
                    value={mode}
                    choices={[
                        { value: 'edit', label: c('Option').t`Edit text` },
                        { value: 'request', label: c('Option').t`Request a change` },
                    ]}
                    onChange={editor.setMode}
                    className="flex-1"
                />
                {aside}
            </div>
            {mode === 'edit' ? (
                <>
                    <textarea
                        ref={fieldRef}
                        className="translate-parts__field lumo-body-medium lumo-color-glyph"
                        value={text}
                        rows={1}
                        dir="auto"
                        aria-label={c('Label').t`Translation`}
                        // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by the reader to write in it
                        autoFocus
                        onChange={(event) => {
                            typedRef.current = event.target.value;
                            setText(event.target.value);
                        }}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            size="small"
                            shape="ghost"
                            onClick={() => editor.addVersion(index, editor.sources[index])}
                        >
                            {c('Action').t`Keep the original`}
                        </Button>
                        {total > 1 && (
                            <span className="ml-auto flex flex-nowrap items-center gap-1 lumo-body-small lumo-color-glyph-mid">
                                <Button
                                    icon
                                    size="small"
                                    shape="ghost"
                                    disabled={position === 1}
                                    onClick={() => editor.step(index, -1)}
                                    title={c('Action').t`Earlier version`}
                                >
                                    <IconChevronLeft alt={c('Action').t`Earlier version`} />
                                </Button>
                                {
                                    // translator: which version of a part's translation is shown, e.g. "2 of 3"
                                    c('Info').t`${position} of ${total}`
                                }
                                <Button
                                    icon
                                    size="small"
                                    shape="ghost"
                                    disabled={position === total}
                                    onClick={() => editor.step(index, 1)}
                                    title={c('Action').t`Later version`}
                                >
                                    <IconChevronRight alt={c('Action').t`Later version`} />
                                </Button>
                            </span>
                        )}
                        <span className="ml-auto">{saveButton}</span>
                    </div>
                </>
            ) : (
                <>
                    {showsTranslation && (
                        <p className="m-0 lumo-body-medium lumo-color-glyph" dir="auto">
                            {current}
                        </p>
                    )}
                    <div>
                        <Button size="small" onClick={() => editor.findAlternatives(index)} disabled={isSeeking}>
                            {isSeeking ? (
                                <CircleLoader size="small" className="mr-2" />
                            ) : (
                                <IconSparkle className="mr-2" />
                            )}
                            {c('Action').t`Alternatives`}
                        </Button>
                    </div>
                    {found && (
                        <ul className="unstyled m-0 flex flex-column gap-1" aria-label={c('Label').t`Alternatives`}>
                            {found.length ? (
                                found.map((alternative) => (
                                    <li key={alternative}>
                                        <button
                                            type="button"
                                            className="translate-parts__alternative w-full text-left px-3 py-2 radius-8 lumo-body-medium lumo-color-glyph"
                                            dir="auto"
                                            onClick={() => editor.addVersion(index, alternative)}
                                        >
                                            {toPlain(index, alternative)}
                                        </button>
                                    </li>
                                ))
                            ) : (
                                <li className="lumo-body-small lumo-color-glyph-mid">
                                    {c('Info').t`No other way to say it.`}
                                </li>
                            )}
                        </ul>
                    )}
                    <textarea
                        ref={commentRef}
                        className="translate-parts__comment lumo-body-medium lumo-color-glyph"
                        value={comment}
                        rows={2}
                        dir="auto"
                        aria-label={c('Label').t`Comment on this part`}
                        // oxlint-disable-next-line jsx-a11y/no-autofocus -- chosen by the reader to write in it
                        autoFocus
                        placeholder={c('Placeholder').t`What should change? Such as "shorter" or "say contract"`}
                        onChange={(event) => {
                            commentTypedRef.current = event.target.value;
                            setComment(event.target.value);
                            editor.setDraft(index, event.target.value);
                        }}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="flex-1 lumo-body-small lumo-color-glyph-mid">
                            {c('Info').t`Applied with the other comments`}
                        </span>
                        {saveButton}
                    </div>
                </>
            )}
            {editor.error?.index === index && (
                <p className="m-0 lumo-body-small lumo-color-signal-danger" role="alert">
                    {editor.error.message}
                </p>
            )}
        </div>
    );
};

const PartPanel = ({
    editor,
    index,
    toPlain,
    onClose,
}: {
    editor: PartEditorState;
    index: number;
    toPlain: Props['toPlain'];
    onClose: () => void;
}) => (
    <div className="p-4">
        <OpenPart
            editor={editor}
            index={index}
            toPlain={toPlain}
            onDone={onClose}
            aside={
                <Button
                    icon
                    size="small"
                    shape="ghost"
                    className="shrink-0"
                    onClick={onClose}
                    title={c('Action').t`Close`}
                >
                    <IconX alt={c('Action').t`Close`} />
                </Button>
            }
        />
    </div>
);

/**
 * `onClose` must stay the same function: the panel listens for clicks outside it again whenever it changes, and a click
 * that comes while it does is missed, as when typed text is saved as the reader clicks away.
 */
export const PartPopover = ({
    editor,
    activeIndex,
    anchorRef,
    toPlain,
    onClose,
}: {
    editor: PartEditorState;
    activeIndex?: number;
    anchorRef: RefObject<HTMLElement | null>;
    toPlain: Props['toPlain'];
    onClose: () => void;
}) => (
    <Dropdown
        isOpen={activeIndex !== undefined}
        anchorRef={anchorRef as RefObject<HTMLElement>}
        onClose={onClose}
        originalPlacement="left-start"
        autoClose={false}
        disableDefaultArrowNavigation
        size={{
            width: '26rem',
            height: DropdownSizeUnit.Dynamic,
            maxWidth: DropdownSizeUnit.Viewport,
            maxHeight: DropdownSizeUnit.Viewport,
        }}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the element is Dropdown's: the role says what it is used as here
        role="dialog"
        aria-label={c('Label').t`Change the translation`}
    >
        {activeIndex !== undefined && (
            <PartPanel
                // Each part opens afresh, with what was typed in the last one kept in it.
                key={activeIndex}
                editor={editor}
                index={activeIndex}
                toPlain={toPlain}
                onClose={onClose}
            />
        )}
    </Dropdown>
);

export const PartEditor = ({ editor, originals, toPlain }: Props) => {
    const [openIndex, setOpenIndex] = useState<number>();
    const [documentComment, setDocumentComment] = useState('');
    const isApplying = editor.applying !== undefined;
    const handleAddComment = (event: FormEvent) => {
        event.preventDefault();
        if (documentComment.trim()) {
            editor.addDocumentComment(documentComment.trim());
            setDocumentComment('');
        }
    };
    const { done = 0, total = 0 } = editor.applying ?? {};
    const count = editor.commentCount;

    return (
        <div className="translate-parts flex-1 flex flex-column flex-nowrap min-h-0">
            <div className="translate-parts__bar flex flex-column flex-nowrap gap-2 px-4 md:px-6 py-3 border-bottom lumo-border">
                <form className="flex flex-nowrap items-center gap-2" onSubmit={handleAddComment}>
                    <input
                        className="translate-parts__document-comment flex-1 min-w-0 lumo-body-medium"
                        value={documentComment}
                        onChange={(event) => setDocumentComment(event.target.value)}
                        dir="auto"
                        aria-label={c('Label').t`Comment on the whole document`}
                        placeholder={c('Placeholder')
                            .t`A comment on the whole document, such as "call the client 'vous'"`}
                    />
                    <Button size="small" type="submit" disabled={!documentComment.trim()}>
                        {c('Action').t`Add`}
                    </Button>
                    <Button size="small" color="norm" disabled={!count || isApplying} onClick={editor.applyComments}>
                        {isApplying && <CircleLoader size="small" className="mr-2" />}
                        {count
                            ? c('Action').ngettext(msgid`Apply ${count} comment`, `Apply ${count} comments`, count)
                            : c('Action').t`Apply comments`}
                    </Button>
                </form>
                {editor.documentComments.length > 0 && (
                    <ul
                        className="unstyled m-0 flex flex-wrap gap-2"
                        aria-label={c('Label').t`Comments on the whole document`}
                    >
                        {editor.documentComments.map((comment, at) => (
                            // The same comment can be added twice.
                            // eslint-disable-next-line react/no-array-index-key
                            <li
                                key={at}
                                className="translate-parts__chip flex flex-nowrap items-center gap-1 pl-3 pr-1 radius-full lumo-body-small"
                            >
                                <span className="text-ellipsis" dir="auto">
                                    {comment}
                                </span>
                                <Button
                                    icon
                                    size="small"
                                    shape="ghost"
                                    onClick={() => editor.removeDocumentComment(at)}
                                    title={c('Action').t`Remove`}
                                >
                                    <IconX alt={c('Action').t`Remove`} />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
                <output className="flex flex-column gap-1 lumo-body-small lumo-color-glyph-mid" aria-live="polite">
                    {isApplying && c('Info').t`Applying the comments…`}
                    {isApplying && total > 0 && <Progress value={done} max={total} aria-hidden="true" />}
                    {!isApplying &&
                        editor.changed !== undefined &&
                        (editor.changed
                            ? c('Info').ngettext(
                                  msgid`${editor.changed} part changed. Open it to go back to its earlier version.`,
                                  `${editor.changed} parts changed. Open one to go back to its earlier version.`,
                                  editor.changed
                              )
                            : c('Info').t`Nothing needed to change.`)}
                    {!isApplying && editor.error && editor.error.index === undefined && (
                        <span className="lumo-color-signal-danger">{editor.error.message}</span>
                    )}
                </output>
            </div>
            <ol className="translate-parts__list unstyled m-0 flex-1 min-h-0 overflow-auto">
                {originals.map((original, index) => {
                    const isOpen = index === openIndex;
                    const translation = toPlain(index, editor.getCurrent(index));
                    const comment = editor.comments[index]?.trim();
                    return (
                        // Parts never change places.
                        // eslint-disable-next-line react/no-array-index-key
                        <li key={index} className="translate-parts__row">
                            <div
                                className="translate-parts__original px-4 md:px-6 py-3 lumo-body-medium lumo-color-glyph-mid"
                                dir="auto"
                            >
                                {original}
                            </div>
                            <div
                                className={clsx(
                                    'translate-parts__translation px-4 md:px-6 py-3 lumo-bg-panel',
                                    editor.isEdited(index) && 'translate-parts__translation--edited'
                                )}
                            >
                                {isOpen ? (
                                    <OpenPart
                                        editor={editor}
                                        index={index}
                                        toPlain={toPlain}
                                        showsTranslation
                                        onDone={() => setOpenIndex(undefined)}
                                    />
                                ) : (
                                    <button
                                        type="button"
                                        className="w-full text-left flex flex-column gap-1 lumo-body-medium lumo-color-glyph"
                                        aria-expanded={false}
                                        onClick={() => setOpenIndex(index)}
                                    >
                                        <span dir="auto" className={clsx(!translation && 'lumo-color-glyph-low')}>
                                            {translation || original}
                                        </span>
                                        {comment && (
                                            <span className="translate-parts__note lumo-body-small" dir="auto">
                                                {comment}
                                            </span>
                                        )}
                                    </button>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
};
