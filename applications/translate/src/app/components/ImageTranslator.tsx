import type { ChangeEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { useBatchedPartEdits } from '../hooks/useBatchedPartEdits';
import { useCare } from '../hooks/useCare';
import { useIsWide } from '../hooks/useIsWide';
import type { LanguageSelection } from '../hooks/useLanguageSelection';
import { useLayoutTranslation } from '../hooks/useLayoutTranslation';
import { useTranslation } from '../hooks/useTranslation';
import { canKeepLayout } from '../layout/LayoutClient';
import { download, getTranslatedFileName } from '../lib/download';
import {
    ACCEPTED_IMAGE_TYPES,
    HEIC_EXTENSIONS,
    HEIC_IMAGE_TYPES,
    IMAGE_EXTENSIONS,
    isHeicFile,
} from '../lib/fileKinds';
import { convertHeicToJpeg } from '../lib/heic';
import { normalizeDetectedLanguage } from '../lib/languages';
import { createPartRequests } from '../lib/partRequests';
import { MAX_IMAGE_FILE_BYTES, TooLargeImageError, UnsupportedImageError, prepareImage } from '../lib/prepareImage';
import type { TranslationStyle } from '../lib/translationStyle';
import { getUiLanguage } from '../lib/uiLanguage';
import { useTier } from '../providers/TierProvider';
import { ChooseFromDriveButton, SaveToDriveButton } from './DriveButtons';
import { DropPanel } from './DropPanel';
import { EditingStatus } from './EditingStatus';
import type { DroppedFile } from './FileDrop';
import { useDroppedFile } from './FileDrop';
import { FileName } from './FileName';
import { ImageLayout, ImageProgress } from './ImageLayout';
import { LimitNotice } from './LimitNotice';
import { Notice } from './Notice';
import { PartPopover, usePartEditor } from './PartEditor';
import type { PartPicking } from './PartMarks';
import { SelectionActions } from './SelectionActions';
import { SignUpPanel } from './SignUpPanel';
import { TranslateWorkspace } from './TranslateWorkspace';
import type { UpsellReason } from './UpsellPrompt';
import { IconCopy, IconDownload, IconGallery, IconLock, IconX } from './icons';

/** In Drive a file can have no type: its name then tells. */
const DRIVE_IMAGE_ACCEPT = [...ACCEPTED_IMAGE_TYPES, ...HEIC_IMAGE_TYPES, ...IMAGE_EXTENSIONS, ...HEIC_EXTENSIONS];
/** HEIC by its extension too: a system that doesn't know its media type would hide HEIC photos otherwise. */
const FILE_IMAGE_ACCEPT = [...ACCEPTED_IMAGE_TYPES, ...HEIC_IMAGE_TYPES, ...HEIC_EXTENSIONS].join(',');

/** How long after a change the image is drawn again: changes that come together draw it once */
const EDIT_DELAY = 300;
/** Characters of a block's translation that name it on the image */
const LABEL_LENGTH = 60;

interface Props {
    languages: LanguageSelection;
    style: TranslationStyle;
    onStyleChange: (style: TranslationStyle) => void;
    onUpsell: (reason: UpsellReason) => void;
    droppedFile?: DroppedFile;
    /** Careful translation as chosen in the settings; used only on a plan that includes it. */
    isCareful: boolean;
    onCarefulChange: (isCareful: boolean) => void;
}

type OutputMode = 'image' | 'text';

interface SelectedImage {
    file: File;
    previewUrl: string;
    base64: string;
}

export const ImageTranslator = ({
    languages,
    style,
    onStyleChange,
    onUpsell: onAppUpsell,
    droppedFile,
    isCareful: isCarefulPreferred,
    onCarefulChange,
}: Props) => {
    const { source, target } = languages;
    const { createNotification } = useNotifications();
    const { limits } = useTier();
    // A limit reached here is the monthly allowance of images.
    const onUpsell = useCallback(
        (reason: UpsellReason) => onAppUpsell(reason === 'limit' ? 'imageLimit' : reason),
        [onAppUpsell]
    );
    const { isCareful, care } = useCare(isCarefulPreferred, onCarefulChange, onUpsell);
    const inputRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
    const isWide = useIsWide();
    // Kept in memory only, like typed text.
    const [image, setImage] = useState<SelectedImage | null>(null);
    const [size, setSize] = useState<{ url: string; width: number; height: number }>();
    const [isPreparing, setIsPreparing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [isLayoutPossible] = useState(canKeepLayout);
    const [outputMode, setOutputMode] = useState<OutputMode>(isLayoutPossible ? 'image' : 'text');

    const textOutput = useTranslation({
        text: '',
        image: image?.base64,
        source,
        target,
        style,
        isCareful,
        enabled: image !== null && limits.canTranslateImages && outputMode === 'text',
        fallbackTarget: languages.fallbackTarget,
        onFallback: languages.setTarget,
    });
    const imageOutput = useLayoutTranslation({
        file: limits.canTranslateImages && outputMode === 'image' ? image?.file : undefined,
        source,
        target,
        style,
        isCareful,
        maxPdfPages: 0,
    });

    const imageOutputRef = useRef(imageOutput);
    imageOutputRef.current = imageOutput;
    const { status } = outputMode === 'image' ? imageOutput : textOutput;
    const result = imageOutput.image;
    const translation = outputMode === 'image' ? (result?.texts.join('\n') ?? '') : textOutput.translation;
    const detectedLanguage =
        outputMode === 'image' ? normalizeDetectedLanguage(result?.language ?? '') : textOutput.detectedLanguage;

    const api = useApi();
    // Each image translated anew starts with nothing changed.
    const [generation, setGeneration] = useState(0);
    useEffect(() => {
        if (imageOutput.status === 'translating') {
            setGeneration((previous) => previous + 1);
        }
    }, [imageOutput.status]);
    const partsRef = useRef<{ generation: number; parts: NonNullable<typeof result>['parts'] }>(undefined);
    if (result?.parts?.length && partsRef.current?.generation !== generation) {
        partsRef.current = { generation, parts: result.parts };
    }
    const parts = partsRef.current?.generation === generation ? partsRef.current.parts : undefined;
    const edits = useBatchedPartEdits(imageOutput.edit, EDIT_DELAY);
    const settingsRef = useRef({ source, target, style });
    settingsRef.current = { source, target, style };
    const partRequests = useMemo(
        () =>
            createPartRequests({
                api,
                signal: edits.signal,
                getUsage: () => imageOutputRef.current.getUsage(),
                // The languages and style the image was translated with are the ones chosen: it is translated again
                // otherwise.
                getSettings: () => settingsRef.current,
                getOriginal: (index) => partsRef.current?.parts?.[index]?.source ?? '',
                getOriginals: () => (partsRef.current?.parts ?? []).map(({ source: text }) => text),
            }),
        []
    );
    const handleChange = (index: number, text: string) => {
        const part = partsRef.current?.parts?.[index];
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
        generation,
    });
    const [activePart, setActivePart] = useState<number>();
    const anchorRef = useRef<HTMLElement | null>(null);
    // The same function each time: see `PartPopover`.
    const closePanel = useCallback(() => setActivePart(undefined), []);
    const picking: PartPicking = {
        activeIndex: activePart,
        isEdited: editor.isEdited,
        hasComment: (index) => !!editor.comments[index]?.trim(),
        onPick: (index, anchor) => {
            anchorRef.current = anchor;
            setActivePart(index);
        },
    };
    const imageEditing =
        imageOutput.status === 'done' && parts
            ? {
                  parts: parts.map(({ rect }, index) => ({
                      index,
                      rect,
                      label: editor.getCurrent(index).slice(0, LABEL_LENGTH),
                  })),
                  picking,
              }
            : undefined;
    useEffect(
        () => () => {
            if (image) {
                URL.revokeObjectURL(image.previewUrl);
            }
        },
        [image]
    );

    const showTooLarge = () => {
        const maxSize = humanSize({ bytes: MAX_IMAGE_FILE_BYTES });
        setError(c('Error').t`This image is larger than ${maxSize}.`);
    };

    const selectImage = async (file: File) => {
        if (!limits.canTranslateImages) {
            onUpsell('images');
            return;
        }
        setError(null);
        if (file.size > MAX_IMAGE_FILE_BYTES) {
            showTooLarge();
            return;
        }
        setIsPreparing(true);
        try {
            const imageFile = isHeicFile(file) ? await convertHeicToJpeg(file) : file;
            const base64 = await prepareImage(imageFile);
            setImage({ file: imageFile, previewUrl: URL.createObjectURL(imageFile), base64 });
            // A new image is drawn again, also after one that was only translated as text.
            setOutputMode(isLayoutPossible ? 'image' : 'text');
        } catch (prepareError) {
            if (prepareError instanceof TooLargeImageError) {
                setError(c('Error').t`This image has too many pixels to be translated. Use a smaller one.`);
                return;
            }
            setError(
                prepareError instanceof UnsupportedImageError
                    ? c('Error').t`This image format isn't supported. Use JPEG, PNG, WebP, GIF, or HEIC.`
                    : c('Error').t`The image couldn't be read. Try another one.`
            );
        } finally {
            setIsPreparing(false);
        }
    };

    useEffect(() => {
        const handlePaste = (event: ClipboardEvent) => {
            const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith('image/'));
            if (file) {
                event.preventDefault();
                void selectImage(file);
            }
        };
        window.addEventListener('paste', handlePaste);
        return () => window.removeEventListener('paste', handlePaste);
    });

    useDroppedFile(droppedFile, ([file]) => {
        void selectImage(file);
    });

    const canCopy = translation !== '' && status !== 'translating';
    const handleCopy = () => {
        textToClipboard(translation);
        createNotification({ text: c('Info').t`Translation copied` });
    };

    const translatedFileName =
        image && result
            ? getTranslatedFileName(image.file.name, target, result.blob.type === 'image/jpeg' ? '.jpg' : '.png')
            : undefined;

    const handleDownload = () => {
        if (result && translatedFileName) {
            download(result.blob, translatedFileName);
        }
    };

    const fit =
        image && size?.url === image.previewUrl
            ? { '--image-width': size.width, '--image-ratio': size.width / size.height }
            : undefined;
    const isPicture =
        image !== null &&
        outputMode === 'image' &&
        status !== 'limit' &&
        status !== 'error' &&
        (status === 'translating' || translation !== '');

    if (!image) {
        const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
                void selectImage(file);
            }
        };

        return (
            <TranslateWorkspace
                languages={languages}
                style={style}
                onStyleChange={onStyleChange}
                care={care}
                split
                contentClassName="translate-image"
            >
                <div className="translate-image__pane flex-1" />
                <div className="translate-image__pane flex-1 lumo-bg-panel" />
                {limits.canTranslateImages ? (
                    <DropPanel
                        icon={!isPreparing && <IconGallery size={12} />}
                        title={c('Title').t`Translate the text in an image`}
                        description={c('Info')
                            .t`Drop or paste an image here, or choose one from your files. JPEG, PNG, WebP, GIF, or HEIC.`}
                    >
                        {isPreparing ? (
                            <CircleLoader size="medium" className="lumo-color-glyph-mid" />
                        ) : (
                            <div className="flex flex-wrap justify-center gap-2">
                                <Button color="norm" size="large" onClick={() => inputRef.current?.click()}>
                                    {c('Action').t`Browse your files`}
                                </Button>
                                {!isWide && (
                                    <Button size="large" onClick={() => cameraRef.current?.click()}>
                                        {c('Action').t`Take a photo`}
                                    </Button>
                                )}
                                <ChooseFromDriveButton
                                    accept={DRIVE_IMAGE_ACCEPT}
                                    getMaxBytes={() => MAX_IMAGE_FILE_BYTES}
                                    onFile={selectImage}
                                    onTooLarge={showTooLarge}
                                />
                            </div>
                        )}
                        {error && (
                            <p className="m-0 lumo-body-small lumo-color-signal-danger" role="alert">
                                {error}
                            </p>
                        )}
                        <input
                            ref={inputRef}
                            type="file"
                            accept={FILE_IMAGE_ACCEPT}
                            className="sr-only"
                            onChange={handleFileInput}
                        />
                        <input
                            ref={cameraRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="sr-only"
                            onChange={handleFileInput}
                        />
                    </DropPanel>
                ) : (
                    <SignUpPanel
                        feature="images"
                        title={c('Title').t`Translate the text in an image`}
                        icon={<IconLock size={12} />}
                        onShowPlans={() => onUpsell('images')}
                    />
                )}
            </TranslateWorkspace>
        );
    }

    const renderOutput = () => {
        if (status === 'limit') {
            return <LimitNotice onUpsell={onUpsell} kind="images" />;
        }
        if (status === 'error') {
            const reason = outputMode === 'image' ? imageOutput.reason : undefined;
            const message =
                (reason === 'tooMuchText' &&
                    c('Error')
                        .t`This image has more text than can be translated at once. Crop it into smaller parts and try again.`) ||
                (reason === 'notResponding' && c('Error').t`This image took too long to translate and was stopped.`) ||
                undefined;
            return (
                <Notice
                    tone="problem"
                    title={c('Title').t`The image couldn't be translated`}
                    actions={
                        outputMode === 'image' && (
                            <Button size="small" onClick={() => setOutputMode('text')}>
                                {c('Action').t`Translate as text only`}
                            </Button>
                        )
                    }
                >
                    {message ?? c('Info').t`Check your connection and try again.`}
                </Notice>
            );
        }
        if (image && isPicture) {
            return (
                <>
                    <ImageLayout originalUrl={image.previewUrl} state={imageOutput} fit={fit} editing={imageEditing} />
                    <PartPopover
                        editor={editor}
                        activeIndex={imageEditing && activePart !== undefined ? activePart : undefined}
                        anchorRef={anchorRef}
                        toPlain={(_, text) => text}
                        onClose={closePanel}
                    />
                </>
            );
        }
        if (translation) {
            return (
                <SelectionActions
                    text={translation}
                    language={target}
                    explainIn={getUiLanguage()}
                    translateInto={detectedLanguage ?? 'en'}
                    getUsage={outputMode === 'image' ? imageOutput.getUsage : textOutput.getUsage}
                    onLimit={() => onUpsell('limit')}
                >
                    {/* The direction of the translation only: the notices around it keep the interface's. */}
                    <p className="m-0 lumo-color-glyph" style={{ whiteSpace: 'pre-wrap' }} dir="auto">
                        {translation}
                    </p>
                </SelectionActions>
            );
        }
        if (status === 'translating') {
            return <CircleLoader className="lumo-color-glyph-mid" />;
        }
        if (status === 'done') {
            return <p className="m-0 lumo-color-glyph-mid">{c('Info').t`No text was found in this image.`}</p>;
        }
        return <p className="m-0 lumo-color-glyph-low">{c('Placeholder').t`Translation`}</p>;
    };

    return (
        <TranslateWorkspace
            languages={languages}
            detectedLanguage={detectedLanguage}
            style={style}
            onStyleChange={onStyleChange}
            care={care}
            split
            contentClassName="translate-image"
        >
            <section
                className="translate-image__pane flex-1 flex flex-column flex-nowrap min-h-0"
                aria-label={c('Label').t`Source image`}
            >
                {/* Above the image: close buttons are usually at the top end */}
                <div className="translate-image__tools flex flex-nowrap items-center justify-end gap-2 px-4 md:px-6 py-3">
                    {error ? (
                        <p className="m-0 mr-auto lumo-body-small lumo-color-signal-danger" role="alert">
                            {error}
                        </p>
                    ) : (
                        <FileName name={image.file.name} className="mr-auto lumo-body-small lumo-color-glyph-mid" />
                    )}
                    {image && (
                        <Button
                            shape="ghost"
                            size="small"
                            className="translate-quiet translate-flush-end inline-flex flex-nowrap items-center gap-2 shrink-0"
                            onClick={() => setImage(null)}
                            // The text is hidden where there is no room for it: the label says it.
                            aria-label={c('Action').t`Remove image`}
                        >
                            <IconX />
                            <span className="translate-image__remove-label">{c('Action').t`Remove image`}</span>
                        </Button>
                    )}
                </div>
                <div
                    className={clsx(
                        'translate-image__card translate-image__source flex-1 flex flex-column flex-nowrap items-center justify-center min-h-0 overflow-hidden',
                        isPicture && 'translate-image__source--repeated'
                    )}
                >
                    {isPreparing ? (
                        <CircleLoader size="medium" className="lumo-color-glyph-mid" />
                    ) : (
                        <img
                            src={image.previewUrl}
                            alt={c('Label').t`Image to translate`}
                            className="translate-image__fit max-w-full max-h-full"
                            style={{ objectFit: 'contain', ...fit }}
                            onLoad={({ currentTarget }) =>
                                setSize({
                                    url: image.previewUrl,
                                    width: currentTarget.naturalWidth,
                                    height: currentTarget.naturalHeight,
                                })
                            }
                        />
                    )}
                </div>
                {/* As high as the other pane's row, so that both images are at the same place and size */}
                <div className="translate-image__tools translate-image__spacer py-3" aria-hidden="true" />
            </section>

            <section
                className="translate-image__pane flex-1 flex flex-column flex-nowrap min-h-0 lumo-bg-panel"
                aria-label={c('Label').t`Translation`}
                aria-busy={status === 'translating'}
            >
                {/* As high as the other pane's row, so that both images are at the same place and size */}
                <div className="translate-image__tools translate-image__spacer py-3" aria-hidden="true" />
                <div
                    className={clsx(
                        'translate-image__output flex-1 min-h-0 lumo-body-large',
                        isPicture
                            ? 'translate-image__card translate-image__picture flex flex-column flex-nowrap items-center justify-center overflow-hidden'
                            : 'p-4 md:p-6 overflow-auto'
                    )}
                    aria-live="polite"
                >
                    {renderOutput()}
                </div>
                <div className="translate-image__tools flex items-center justify-end gap-2 px-4 md:px-6 py-3">
                    {isPicture && status === 'translating' && <ImageProgress state={imageOutput} className="mr-auto" />}
                    {imageEditing && (
                        <EditingStatus
                            editor={editor}
                            hint={c('Info').t`Click a text to change it`}
                            isUpdating={edits.isUpdating}
                            updatingLabel={c('Info').t`Drawing the changes…`}
                            error={
                                edits.hasError
                                    ? c('Error').t`The last changes couldn't be drawn.`
                                    : editor.error?.message
                            }
                        />
                    )}
                    {result && !result.hasChanged && translation && !imageEditing && (
                        <p className="m-0 mr-auto lumo-body-small lumo-color-glyph-mid">
                            {c('Info').t`Nothing to translate: the text is already in this language.`}
                        </p>
                    )}
                    {/* Hidden rather than removed, so the row keeps its height */}
                    <Tooltip originalPlacement="bottom" title={c('Action').t`Copy translation`}>
                        <Button
                            icon
                            size="small"
                            className={clsx('shrink-0', !canCopy && 'visibility-hidden')}
                            onClick={handleCopy}
                            disabled={!canCopy}
                            aria-label={c('Action').t`Copy translation`}
                        >
                            <IconCopy />
                        </Button>
                    </Tooltip>
                    {result?.hasChanged && translatedFileName && (
                        <SaveToDriveButton file={result.blob} name={translatedFileName} />
                    )}
                    {result?.hasChanged && (
                        // The image with the last changes is still being drawn.
                        <Button color="norm" size="small" onClick={handleDownload} disabled={edits.isUpdating}>
                            <IconDownload className="mr-2" />
                            {c('Action').t`Download`}
                        </Button>
                    )}
                </div>
            </section>
        </TranslateWorkspace>
    );
};
