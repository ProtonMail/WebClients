import { useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import { useUnmountSignal } from '../hooks/useBatchedPartEdits';
import type { DocumentProgress } from '../lib/documentQueue';
import { download, getTranslatedFileName } from '../lib/download';
import { isConnectionError, isUsageLimitError } from '../lib/errors';
import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import { AUTO_DETECT, isSameLanguage } from '../lib/languages';
import { createPartRequests } from '../lib/partRequests';
import { splitIntoChunks } from '../lib/splitIntoChunks';
import type { TextParts } from '../lib/textParts';
import { joinParts, pairParts } from '../lib/textParts';
import { translate } from '../lib/translate';
import type { TranslationStyle } from '../lib/translationStyle';
import { createUsage } from '../lib/usage';
import { useTier } from '../providers/TierProvider';
import { DocumentPanes } from './DocumentPanes';
import { SaveToDriveButton } from './DriveButtons';
import { FileName } from './FileName';
import { PartEditor, usePartEditor } from './PartEditor';
import { RemoveDocumentButton } from './RemoveDocumentButton';
import type { UpsellReason } from './UpsellPrompt';
import { IconDownload, IconPen } from './icons';

interface Props {
    file: File;
    source: SourceLanguage;
    target: Language;
    style: TranslationStyle;
    /** The model reasons before it translates: slower, with fewer mistakes of meaning */
    isCareful: boolean;
    /** Whether it is the document on screen. Another one is translated all the same, and shows nothing. */
    isShown: boolean;
    onStatus: (progress: DocumentProgress) => void;
    onDetected: (language: LanguageCode | undefined) => void;
    onSaved: () => void;
    onEdited: () => void;
    onChooseFile: () => void;
    onClose: () => void;
    canRemove: boolean;
    onUpsell: (reason: UpsellReason) => void;
}

export const TextTranslation = ({
    file,
    source,
    target,
    style,
    isCareful,
    isShown,
    onStatus,
    onDetected,
    onSaved,
    onEdited,
    onChooseFile,
    onClose,
    canRemove,
    onUpsell,
}: Props) => {
    const api = useApi();
    const { limits } = useTier();
    const [usage] = useState(() => createUsage('document'));
    const [text, setText] = useState('');
    const [translated, setTranslated] = useState<string[]>([]);
    const [total, setTotal] = useState(0);
    const [isDone, setDone] = useState(false);
    const [edited, setEdited] = useState<string>();
    const [isEditing, setEditing] = useState(false);
    const fileName = getTranslatedFileName(file.name, target);

    // What it was opened with: it isn't translated again when the settings change.
    const startRef = useRef({ api, limits, source, target, style, onStatus, onDetected, onUpsell });
    startRef.current = { ...startRef.current, onStatus, onDetected, onUpsell };

    useEffect(() => {
        const { api, limits, source, target, style } = startRef.current;
        const controller = new AbortController();
        const fail = (progress: DocumentProgress) => {
            if (!controller.signal.aborted) {
                controller.abort();
                startRef.current.onStatus(progress);
            }
        };

        const run = async () => {
            // Read and translated in memory: the file is never uploaded as a file or stored.
            const content = await file.text();
            const chunks = splitIntoChunks(content, limits.maxTextLength);
            setText(content);
            setTotal(chunks.length);
            const parts: string[] = [];
            // One chunk at a time. With auto-detect, the language detected in the first chunk is used for the rest:
            // a short chunk, or one that is mostly timestamps or numbers (SRT, VTT, CSV), could be detected wrongly.
            let lockedSource: SourceLanguage = source;
            for (const chunk of chunks) {
                if (!chunk.trim()) {
                    parts.push(chunk);
                } else {
                    const result = await translate(api, {
                        text: chunk,
                        source: lockedSource,
                        target,
                        style,
                        isCareful,
                        usage,
                        signal: controller.signal,
                    });
                    // A document is never translated into the language it is in. Unlike typed text, the target
                    // isn't changed for the user: the file that comes out is theirs to choose.
                    if (
                        lockedSource === AUTO_DETECT &&
                        result.detectedLanguage &&
                        isSameLanguage(result.detectedLanguage, target)
                    ) {
                        fail({ state: 'inTarget', language: target });
                        return;
                    }
                    // Keep the whitespace around each chunk, which the model trims.
                    const leading = chunk.match(/^\s*/)?.[0] ?? '';
                    const trailing = chunk.slice(chunk.trimEnd().length);
                    parts.push(`${leading}${result.translation}${trailing}`);
                    if (lockedSource === AUTO_DETECT && result.detectedLanguage) {
                        lockedSource = result.detectedLanguage;
                        startRef.current.onDetected(result.detectedLanguage);
                    }
                }
                if (controller.signal.aborted) {
                    return;
                }
                setTranslated([...parts]);
            }
            setDone(true);
        };

        run().catch((error) => {
            if (controller.signal.aborted) {
                return;
            }
            if (isUsageLimitError(error)) {
                fail({ state: 'limit' });
                startRef.current.onUpsell('limit');
                return;
            }

            fail({
                state: 'failed',
                message: isConnectionError(error)
                    ? c('Error').t`The document couldn't be translated. Check your connection and try again.`
                    : c('Error').t`The document couldn't be translated. Try again.`,
            });
        });
        return () => controller.abort();
    }, [file]);

    const result = edited ?? translated.join('');
    const blob = useMemo(
        () => (isDone ? new Blob([result], { type: 'text/plain;charset=utf-8' }) : undefined),
        [isDone, result]
    );

    const partsRef = useRef<TextParts>(undefined);
    const parts = useMemo(
        () => (isDone ? pairParts(text, translated.join('')) : undefined),
        [isDone, text, translated]
    );
    // A copy, which takes the reader's changes: the parts the editor started from stay as they were.
    partsRef.current ??= parts && { ...parts };
    const editSignal = useUnmountSignal();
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
                getOriginal: (index) => partsRef.current?.originals[index] ?? '',
                getOriginals: () => partsRef.current?.originals ?? [],
            }),
        []
    );
    const editor = usePartEditor({
        sources: parts?.originals ?? [],
        translations: parts?.translations ?? [],
        requests: partRequests,
        onChange: (index, translation) => {
            onEdited();
            const current = partsRef.current;
            if (current) {
                // What lies around a paragraph stays: its own line breaks at its end too.
                const previous = current.translations[index];
                const ending = previous.slice(previous.trimEnd().length);
                current.translations = current.translations.map((part, at) =>
                    at === index ? translation.trimEnd() + ending : part
                );
                setEdited(joinParts(current.translations, current.between));
            }
        },
        onUpsell: () => startRef.current.onUpsell('limit'),
    });

    useEffect(() => {
        if (blob) {
            startRef.current.onStatus({ state: 'done', result: blob, name: fileName });
        } else {
            startRef.current.onStatus({ state: 'working', done: translated.length, total, unit: 'parts' });
        }
    }, [blob, translated.length, total]);

    if (!isShown) {
        return null;
    }

    const currentPart = Math.min(translated.length + 1, total);
    return (
        <DocumentPanes
            body={
                isEditing && parts ? (
                    <PartEditor editor={editor} originals={parts.originals} toPlain={(_, part) => part} />
                ) : undefined
            }
            original={
                <div className="p-4 md:p-6 lumo-body-medium lumo-color-glyph text-pre-wrap text-break" dir="auto">
                    {text}
                </div>
            }
            translation={
                <div className="p-4 md:p-6 lumo-body-medium lumo-color-glyph text-pre-wrap text-break" dir="auto">
                    {result}
                </div>
            }
            originalTools={<FileName name={file.name} className="lumo-body-small lumo-color-glyph-mid" />}
            translationTools={
                <>
                    {!blob && (
                        <output className="mr-auto flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid">
                            <CircleLoader size="small" className="shrink-0" />
                            {
                                // translator: how much of a document is translated so far, e.g. "Translating: part 2 of 5"
                                c('Info').t`Translating: part ${currentPart} of ${total}`
                            }
                        </output>
                    )}
                    {parts && (
                        <Button
                            size="small"
                            shape={isEditing ? 'solid' : 'outline'}
                            aria-pressed={isEditing}
                            onClick={() => setEditing((previous) => !previous)}
                        >
                            {!isEditing && <IconPen className="mr-2" />}
                            {isEditing ? c('Action').t`Done` : c('Action').t`Edit`}
                        </Button>
                    )}
                    {!isEditing && (
                        <Button size="small" onClick={onChooseFile}>
                            {c('Action').t`Another file`}
                        </Button>
                    )}
                    {blob && <SaveToDriveButton file={blob} name={fileName} onSaved={onSaved} />}
                    {blob ? (
                        <Button
                            color="norm"
                            size="small"
                            onClick={() => {
                                download(blob, fileName);
                                onSaved();
                            }}
                        >
                            <IconDownload className="mr-2" />
                            {c('Action').t`Download`}
                        </Button>
                    ) : (
                        <Button shape="ghost" size="small" onClick={onClose}>
                            {c('Action').t`Cancel`}
                        </Button>
                    )}
                    {blob && canRemove && !isEditing && <RemoveDocumentButton size="small" onClick={onClose} />}
                </>
            }
        />
    );
};
