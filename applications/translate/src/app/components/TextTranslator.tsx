import { useCallback, useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c, msgid } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import DictationControl from '@proton/lumo-ui/shared-components/DictationControl/DictationControl';
import { LUMO_APP_NAME } from '@proton/shared/lib/constants';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';

import { useCare } from '../hooks/useCare';
import type { MicrophoneProblem } from '../hooks/useDictation';
import { useDictation } from '../hooks/useDictation';
import type { LanguageSelection } from '../hooks/useLanguageSelection';
import { usePinyin } from '../hooks/usePinyin';
import { useTranslation } from '../hooks/useTranslation';
import { useVariations } from '../hooks/useVariations';
import { getDictationLanguage } from '../lib/dictationLanguage';
import { UntranslatedError } from '../lib/errors';
import { cleanInvisibleCharacters } from '../lib/invisibleCharacters';
import type { Language } from '../lib/languages';
import { AUTO_DETECT } from '../lib/languages';
import { NEXT_TIER, TIER_LIMITS } from '../lib/tiers';
import type { TranslationStyle } from '../lib/translationStyle';
import { getUiLanguage } from '../lib/uiLanguage';
import { useAccount } from '../providers/AccountProvider';
import { useTier } from '../providers/TierProvider';
import { LimitNotice } from './LimitNotice';
import { Notice } from './Notice';
import { SelectionActions } from './SelectionActions';
import { TranslateWorkspace } from './TranslateWorkspace';
import { TranslationFeedback } from './TranslationFeedback';
import { AlternativesList, PhrasedTranslation, VariationsStatus } from './TranslationVariations';
import type { UpsellReason } from './UpsellPrompt';
import { WrittenWords } from './Words';
import { IconCopy, IconLightbulb, IconMicrophone, IconRefresh, IconUndo, IconX } from './icons';

import './TextTranslator.scss';

interface Props {
    languages: LanguageSelection;
    style: TranslationStyle;
    onStyleChange: (style: TranslationStyle) => void;
    onUpsell: (reason: UpsellReason) => void;
    /** Careful translation as chosen in the settings; used only on a plan that includes it. */
    isCareful: boolean;
    onCarefulChange: (isCareful: boolean) => void;
}

/** Whether the browser makes a text field as high as its text: the unseen copy that does it otherwise isn't needed. */
const SIZES_FIELD_BY_TEXT = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

const getTextSizeClass = (length: number) => {
    if (length <= 90) {
        return 'translate-text__body--large';
    }
    if (length <= 240) {
        return 'translate-text__body--medium';
    }
    if (length <= 560) {
        return 'translate-text__body--small';
    }
    return 'translate-text__body--smallest';
};

const getDictationProblemMessage = (problem: MicrophoneProblem | undefined) => {
    if (problem === 'blocked') {
        return c('Error').t`Microphone blocked. Allow it in your browser settings.`;
    }

    if (problem === 'missing') {
        return c('Error').t`No microphone detected. Connect a microphone or check your system settings.`;
    }

    if (problem === 'busy') {
        return c('Error').t`Your microphone is busy. Close other apps or tabs using it, then try again.`;
    }

    return c('Error').t`Dictation couldn't start. Try again.`;
};

export const TextTranslator = ({
    languages,
    style,
    onStyleChange,
    onUpsell,
    isCareful: isCarefulPreferred,
    onCarefulChange,
}: Props) => {
    const { source, target } = languages;
    const { createNotification } = useNotifications();
    const { tier, limits } = useTier();
    const { isCareful, care } = useCare(isCarefulPreferred, onCarefulChange, onUpsell);
    const { isSignedIn, openPlans } = useAccount();
    // The text stays in memory only: it is never saved, so closing the tab clears it.
    const [text, setText] = useState('');
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Each update carries the whole transcript so far (segments are revised in place), so it is
    // appended to the text typed before dictation started, not to the current value.
    const textBeforeDictationRef = useRef('');
    const handleTranscriptUpdate = useCallback((transcript: string) => {
        const base = textBeforeDictationRef.current;
        const trimmed = transcript.replace(/^\s+/, '');
        const needsSpace = base !== '' && !/\s$/.test(base);
        setText(trimmed === '' ? base : `${base}${needsSpace ? ' ' : ''}${trimmed}`);
    }, []);

    const { isDictating, isConnected, dictationError, microphoneProblem, toggleDictation, getAudioLevel } =
        useDictation({
            onTranscriptUpdate: handleTranscriptUpdate,
            language: getDictationLanguage(source),
        });

    const handleMicrophoneClick = () => {
        if (!limits.canUseVoice) {
            onUpsell('voice');
            return;
        }
        textBeforeDictationRef.current = text;
        toggleDictation();
    };

    const focusTextEnd = () => {
        setTimeout(() => {
            const textarea = textareaRef.current;
            textarea?.focus();
            textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
        }, 0);
    };

    const handleAcceptDictation = () => {
        toggleDictation();
        focusTextEnd();
    };

    const handleCancelDictation = () => {
        toggleDictation();
        setText(textBeforeDictationRef.current);
        focusTextEnd();
    };

    const isOverLimit = text.length > limits.maxTextLength;
    const {
        status,
        translation,
        isOutdated,
        detectedLanguage,
        modelID,
        error,
        setKnownTranslation,
        replaceTranslation,
        retry,
        getUsage,
    } = useTranslation({
        text,
        source,
        target,
        style,
        isCareful,
        // Transcribe first, then translate once: the transcript keeps changing while it's being spoken.
        enabled: !isOverLimit && !isDictating,
        fallbackTarget: languages.fallbackTarget,
        onFallback: languages.setTarget,
    });

    const effectiveSource = source === AUTO_DETECT ? detectedLanguage : source;

    const variations = useVariations({
        sourceText: text,
        translation,
        isComplete: status === 'done',
        source: effectiveSource,
        target,
        explainIn: getUiLanguage(),
        style,
        getUsage,
        onLimit: () => onUpsell('limit'),
    });
    const shownTranslation = variations.displayedText;
    const pinyin = usePinyin(shownTranslation, target);

    // The texts a rewrite replaced, oldest first, to go back to. They belong to the translation in `text`:
    // a new translation leaves them behind.
    const [rewrites, setRewrites] = useState<{ text: string; previous: string[] }>();
    const previousTexts = rewrites?.text === translation ? rewrites.previous : [];

    const handleRewritten = (next: string) => {
        setRewrites({ text: next, previous: [...previousTexts, shownTranslation] });
        replaceTranslation(next);
    };

    const handleUndoRewrite = () => {
        const previous = previousTexts.at(-1);
        if (previous !== undefined) {
            setRewrites({ text: previous, previous: previousTexts.slice(0, -1) });
            replaceTranslation(previous);
        }
    };

    const handleSwap = (newTarget: Language) => {
        languages.setPair(target, newTarget);
        if (translation) {
            setText(shownTranslation);
            // A finished translation swaps with its source text, so nothing is sent again. A chosen variation is
            // no longer an exact translation of the source text, so it is translated again.
            if (status === 'done' && shownTranslation === translation) {
                setKnownTranslation({ text: translation, source: target, target: newTarget, style }, text);
            }
        }
    };

    const handleCopy = () => {
        textToClipboard(shownTranslation);
        createNotification({ text: c('Info').t`Translation copied` });
    };

    const handleLongerTexts = () => {
        // A visitor gets the choice of a free account or a plan.
        if (tier === 'free') {
            onUpsell('length');
        } else if (openPlans) {
            openPlans(tier === 'paid' ? 'api' : 'paid');
        } else {
            onUpsell('length');
        }
    };

    const placeholder = c('Placeholder').t`Type or paste text to translate`;
    const characterCount = text.length.toLocaleString();
    // Invisible characters are never sent to the model (see `lib/lumo.ts`). The user is told, since they can
    // carry text nobody sees, and can take them out of the box too.
    const hidden = useMemo(() => cleanInvisibleCharacters(text), [text]);
    const characterLimit = limits.maxTextLength.toLocaleString();

    const bodyClass = clsx('translate-text__body', getTextSizeClass(Math.max(text.length, shownTranslation.length)));

    const renderActions = () => (
        <div className="translate-text__actions flex flex-wrap items-center gap-1 mt-3 lumo-body-medium">
            <Tooltip originalPlacement="bottom" title={c('Action').t`Copy translation`}>
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="translate-quiet"
                    onClick={handleCopy}
                    disabled={status === 'translating'}
                    aria-label={c('Action').t`Copy translation`}
                >
                    <IconCopy />
                </Button>
            </Tooltip>
            <Tooltip originalPlacement="bottom" title={c('Action').t`Translate again`}>
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="translate-quiet"
                    onClick={retry}
                    disabled={status === 'translating'}
                    aria-label={c('Action').t`Translate again`}
                >
                    <IconRefresh />
                </Button>
            </Tooltip>
            {variations.isAvailable && (
                <Button
                    shape="ghost"
                    size="small"
                    className="translate-quiet inline-flex flex-nowrap items-center gap-2"
                    onClick={variations.toggle}
                    aria-pressed={variations.isVisible}
                >
                    <IconLightbulb className="shrink-0" />
                    {c('Action').t`Alternatives`}
                </Button>
            )}
            {previousTexts.length > 0 && status === 'done' && (
                <Button
                    shape="ghost"
                    size="small"
                    className="translate-quiet inline-flex items-center gap-2"
                    onClick={handleUndoRewrite}
                >
                    <IconUndo />
                    {c('Action').t`Undo rewrite`}
                </Button>
            )}
            {isSignedIn && status === 'done' && (
                <div className="translate-flush-end flex flex-nowrap items-center gap-1 ml-auto">
                    <TranslationFeedback
                        subject={{
                            sourceText: text.trim(),
                            translation: shownTranslation,
                            source,
                            detectedLanguage,
                            target,
                            style,
                            modelID,
                            isAlternative: shownTranslation !== translation,
                            isRewritten: previousTexts.length > 0,
                        }}
                    />
                </div>
            )}
        </div>
    );

    // The dictation control is higher than its button, which makes up the rest of the distance.
    const renderTools = () => (
        <div className="translate-text__actions translate-text__tools flex flex-nowrap items-center gap-2 mt-2 lumo-label-small">
            <DictationControl
                isDictating={isDictating}
                isConnected={isConnected}
                hasError={dictationError}
                getAudioLevel={getAudioLevel}
                onCancel={handleCancelDictation}
                onAccept={handleAcceptDictation}
            >
                <Tooltip originalPlacement="bottom" title={c('Action').t`Speak`}>
                    <Button
                        icon
                        shape="ghost"
                        size="small"
                        // Beside a long notice, it keeps its size.
                        className="translate-quiet shrink-0"
                        onClick={handleMicrophoneClick}
                        aria-label={c('Action').t`Speak`}
                    >
                        <IconMicrophone />
                    </Button>
                </Tooltip>
            </DictationControl>
            {/* While dictating, the control shows the error itself */}
            {dictationError && !isDictating && (
                <span className="lumo-color-signal-danger" role="alert">
                    {getDictationProblemMessage(microphoneProblem)}
                </span>
            )}
            {hidden.removed > 0 && !isOverLimit && (
                <span className="lumo-color-glyph-mid">
                    {c('Info').ngettext(
                        msgid`${hidden.removed} hidden character isn't translated.`,
                        `${hidden.removed} hidden characters aren't translated.`,
                        hidden.removed
                    )}{' '}
                    <button
                        type="button"
                        className="link align-baseline"
                        onClick={() => setText(hidden.text)}
                        disabled={isDictating}
                    >
                        {c('Action').t`Remove them`}
                    </button>
                </span>
            )}
            {/* Only past the plan's limit: a count from the start would read as a limit before there is one. The notice
                below the box says it in words. */}
            {isOverLimit && (
                <span className="shrink-0 ml-auto lumo-color-signal-danger">
                    {characterCount} / {characterLimit}
                </span>
            )}
        </div>
    );

    const renderOutput = () => {
        if (isOverLimit) {
            const nextTier = NEXT_TIER[tier];
            // API plans have the highest limit: there is nothing to offer them, but a shorter text.
            if (!nextTier) {
                return (
                    <Notice tone="problem" title={c('Title').t`This text is too long`}>
                        {c('Info')
                            .t`It has ${characterCount} characters, and up to ${characterLimit} can be translated at once. Shorten it, or translate it in parts.`}
                    </Notice>
                );
            }
            const nextLimit = TIER_LIMITS[nextTier].maxTextLength.toLocaleString();
            const getMessage = () => {
                if (tier === 'free') {
                    return c('Info')
                        .t`This text has ${characterCount} characters, and visitors can translate up to ${characterLimit} at once. A free account raises that to ${nextLimit}.`;
                }
                if (tier === 'registered') {
                    return c('Info')
                        .t`This text has ${characterCount} characters, and your plan translates up to ${characterLimit} at once. Paid plans translate up to ${nextLimit}.`;
                }
                return (
                    c('Info')
                        // translator: ${LUMO_APP_NAME} is "Lumo", the product whose API also pays for translations
                        .t`This text has ${characterCount} characters, and your plan translates up to ${characterLimit} at once. Plans with the ${LUMO_APP_NAME} API translate up to ${nextLimit}.`
                );
            };
            return (
                <Notice
                    tone="upsell"
                    title={c('Title').t`Translate longer texts`}
                    actions={
                        <Button color="norm" size="small" onClick={handleLongerTexts}>
                            {tier === 'free' ? c('Action').t`Get a free account` : c('Action').t`Upgrade`}
                        </Button>
                    }
                >
                    {getMessage()}
                </Notice>
            );
        }
        if (status === 'limit') {
            return <LimitNotice onUpsell={onUpsell} />;
        }
        if (status === 'error') {
            return (
                <Notice
                    tone="problem"
                    title={
                        error instanceof UntranslatedError
                            ? c('Title').t`This text couldn't be translated`
                            : c('Title').t`The translation couldn't be completed`
                    }
                    actions={
                        <Button size="small" onClick={retry}>
                            {c('Action').t`Try again`}
                        </Button>
                    }
                >
                    {error instanceof UntranslatedError
                        ? c('Info').t`Try rewording it or choosing another language.`
                        : c('Info').t`Check your connection and try again.`}
                </Notice>
            );
        }
        if (translation) {
            return (
                <>
                    <SelectionActions
                        text={shownTranslation}
                        language={target}
                        explainIn={getUiLanguage()}
                        translateInto={effectiveSource ?? 'en'}
                        rewrite={
                            status === 'done'
                                ? { sourceText: text, source: effectiveSource, target, onDone: handleRewritten }
                                : undefined
                        }
                        getUsage={getUsage}
                        onLimit={() => onUpsell('limit')}
                    >
                        {/* The direction of the translation only: the buttons and notices around it keep the interface's. */}
                        <p
                            dir="auto"
                            className={clsx(
                                'translate-text__output m-0',
                                // Outdated: a little grey while the text is written, very grey once it is sent.
                                !isOutdated && 'lumo-color-glyph',
                                isOutdated && status !== 'translating' && 'lumo-color-glyph-mid',
                                isOutdated && status === 'translating' && 'lumo-color-glyph-disabled'
                            )}
                        >
                            {variations.isVisible && variations.variations && variations.phraseChoices ? (
                                <PhrasedTranslation
                                    translation={translation}
                                    language={target}
                                    phrases={variations.variations.phrases}
                                    choices={variations.phraseChoices}
                                    onChoose={variations.choosePhrase}
                                />
                            ) : (
                                <WrittenWords
                                    text={shownTranslation}
                                    language={target}
                                    isStreaming={status === 'translating' && !isOutdated}
                                />
                            )}
                        </p>
                    </SelectionActions>
                    {pinyin && (
                        // Latin letters, so it reads left to right whatever the interface's direction.
                        <p
                            dir="ltr"
                            lang="zh-Latn-pinyin"
                            className="translate-text__pinyin m-0 mt-2 lumo-body-medium lumo-color-glyph-mid"
                        >
                            {pinyin}
                        </p>
                    )}
                    {renderActions()}
                    {variations.isVisible && (
                        <VariationsStatus
                            status={variations.status}
                            hasPhrases={Boolean(variations.phraseChoices && variations.variations?.phrases.length)}
                        />
                    )}
                    {variations.isVisible && variations.options.length > 0 && (
                        <AlternativesList options={variations.options} onChoose={variations.chooseOption} />
                    )}
                </>
            );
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
            onSwap={handleSwap}
            split
            inputRef={textareaRef}
        >
            <section
                className="translate-text__pane flex-1 flex flex-column flex-nowrap min-h-0"
                aria-label={c('Label').t`Source text`}
            >
                <div className="relative flex-1 flex flex-column flex-nowrap min-h-0">
                    {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- a click in the empty part of the pane goes to the text field, which the keyboard reaches by itself */}
                    <div
                        className="translate-text__scroll flex-1 overflow-auto"
                        onClick={(event) => {
                            if (event.target === event.currentTarget) {
                                focusTextEnd();
                            }
                        }}
                    >
                        <SelectionActions
                            text={text}
                            language={effectiveSource}
                            explainIn={getUiLanguage()}
                            translateInto={target}
                            getUsage={getUsage}
                            onLimit={() => onUpsell('limit')}
                        >
                            <div
                                className={clsx('translate-text__grow', bodyClass)}
                                data-value={SIZES_FIELD_BY_TEXT ? undefined : text || placeholder}
                            >
                                <textarea
                                    ref={textareaRef}
                                    className="translate-text__input w-full border-none lumo-color-glyph resize-none"
                                    rows={1}
                                    value={text}
                                    onChange={(event) => setText(event.target.value)}
                                    // Read-only while dictating, so typed text can't be overwritten by the next transcript update.
                                    readOnly={isDictating}
                                    placeholder={placeholder}
                                    aria-label={c('Label').t`Text to translate`}
                                    dir="auto"
                                    autoFocus
                                />
                            </div>
                        </SelectionActions>
                        {renderTools()}
                    </div>
                    {text && !isDictating && (
                        // In the text's size, for the line it is centred on
                        <div className={clsx('translate-text__clear absolute flex', bodyClass)}>
                            {/* Over its button, in the empty end of the language bar: under or beside it, it would cover the text. */}
                            <Tooltip originalPlacement="top" title={c('Action').t`Clear text`}>
                                <Button
                                    icon
                                    shape="ghost"
                                    size="small"
                                    className="translate-quiet"
                                    onClick={() => {
                                        setText('');
                                        textareaRef.current?.focus();
                                    }}
                                    aria-label={c('Action').t`Clear text`}
                                >
                                    <IconX />
                                </Button>
                            </Tooltip>
                        </div>
                    )}
                </div>
            </section>

            <section
                className="translate-text__pane flex-1 flex flex-column flex-nowrap min-h-0 lumo-bg-panel"
                aria-label={c('Label').t`Translation`}
                aria-busy={status === 'translating'}
            >
                <div className="relative flex-1 flex flex-column flex-nowrap min-h-0">
                    <div className={clsx('translate-text__scroll flex-1 overflow-auto', bodyClass)} aria-live="polite">
                        {renderOutput()}
                    </div>
                    {status === 'translating' && (
                        <div className="translate-text__working absolute top-0 right-0 flex items-center justify-center lumo-color-glyph-brand-text">
                            <CircleLoader />
                        </div>
                    )}
                </div>
            </section>
        </TranslateWorkspace>
    );
};
