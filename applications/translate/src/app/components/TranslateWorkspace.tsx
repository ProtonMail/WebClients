import type { ComponentProps, ReactNode, RefObject } from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';

import type { LanguageSelection, LanguageSide } from '../hooks/useLanguageSelection';
import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import { AUTO_DETECT, isSameLanguage } from '../lib/languages';
import type { TranslationStyle } from '../lib/translationStyle';
import { LanguageBar } from './LanguageBar';
import { LanguagePicker } from './LanguagePicker';
import { StyleSettings } from './StyleSettings';

import './TranslateWorkspace.scss';

interface Props {
    languages: LanguageSelection;
    detectedLanguage?: LanguageCode;
    style: TranslationStyle;
    onStyleChange: (style: TranslationStyle) => void;
    care?: ComponentProps<typeof StyleSettings>['care'];
    /**
     * Replaces the default swap, which exchanges the two languages, for a mode that swaps its content too.
     * Called with the language the source text is in.
     */
    onSwap?: (source: Language) => void;
    split?: boolean;
    /** The field to type in, which gets the focus once a language is chosen by pressing Enter in the search. */
    inputRef?: RefObject<HTMLElement | null>;
    contentClassName?: string;
    aside?: ReactNode;
    children: ReactNode;
}

export const TranslateWorkspace = ({
    languages,
    detectedLanguage,
    style,
    onStyleChange,
    care,
    onSwap,
    split = false,
    inputRef,
    contentClassName,
    aside,
    children,
}: Props) => {
    const pickerId = useId();
    const [openSide, setOpenSide] = useState<LanguageSide>();
    const triggerRef = useRef<HTMLElement | null>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const focusAfterCloseRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (contentRef.current) {
            contentRef.current.inert = openSide !== undefined;
        }
        // Here, once `inert` is lifted: the content can't take the focus before.
        if (openSide === undefined) {
            focusAfterCloseRef.current?.focus();
            focusAfterCloseRef.current = null;
        }
    }, [openSide]);

    const { source, target } = languages;
    const effectiveSource = source === AUTO_DETECT ? detectedLanguage : source;
    const canSwap = effectiveSource !== undefined && effectiveSource !== target;

    const handleSwap = () => {
        if (!effectiveSource) {
            return;
        }
        if (onSwap) {
            onSwap(effectiveSource);
        } else {
            languages.setPair(target, effectiveSource);
        }
    };

    // Back to the button that opened the list by default, as when a menu closes.
    const closePicker = (focusAfter = triggerRef.current) => {
        focusAfterCloseRef.current = focusAfter;
        setOpenSide(undefined);
    };

    const handleToggleSide = (side: LanguageSide, trigger: HTMLElement) => {
        triggerRef.current = trigger;
        setOpenSide(openSide === side ? undefined : side);
    };

    // A language is never translated into itself. Choosing on one side the language of the other swaps the two,
    // with their content in a mode that swaps it. The source counts with the language detected in it.
    const chooseSource = (next: SourceLanguage) => {
        if (next !== AUTO_DETECT && isSameLanguage(next, target) && canSwap) {
            handleSwap();
        } else {
            languages.setSource(next);
        }
    };

    const chooseTarget = (next: Language) => {
        if (effectiveSource !== undefined && isSameLanguage(next, effectiveSource) && canSwap) {
            handleSwap();
        } else {
            languages.setTarget(next);
        }
    };

    const handleChoose = (language: SourceLanguage, isFromSearch: boolean) => {
        if (openSide === 'source') {
            chooseSource(language);
        } else if (language !== AUTO_DETECT) {
            chooseTarget(language);
        }
        // Typing goes on in the text, with the keyboard that typed the search.
        closePicker(isFromSearch ? (inputRef?.current ?? triggerRef.current) : triggerRef.current);
    };

    // Stable functions for the memoised bar, which isn't drawn again with every letter typed.
    const barRef = useRef({ chooseSource, chooseTarget, handleSwap, handleToggleSide });
    barRef.current = { chooseSource, chooseTarget, handleSwap, handleToggleSide };
    const bar = useMemo(
        () => ({
            onChooseSource: (language: SourceLanguage) => {
                barRef.current.chooseSource(language);
                setOpenSide(undefined);
            },
            onChooseTarget: (language: Language) => {
                barRef.current.chooseTarget(language);
                setOpenSide(undefined);
            },
            onSwap: () => barRef.current.handleSwap(),
            onToggleSide: (side: LanguageSide, trigger: HTMLElement) => barRef.current.handleToggleSide(side, trigger),
        }),
        []
    );
    const styleSettings = useMemo(
        () => <StyleSettings style={style} onChange={onStyleChange} care={care} />,
        [style, onStyleChange, care]
    );

    const workspace = (
        <div className="flex-1 flex flex-column flex-nowrap min-h-0 min-w-0">
            <LanguageBar
                languages={languages}
                detectedLanguage={detectedLanguage}
                {...bar}
                canSwap={canSwap}
                openSide={openSide}
                pickerId={pickerId}
                split={split}
            >
                {styleSettings}
            </LanguageBar>
            <div className="relative flex-1 flex flex-column flex-nowrap min-h-0">
                <div
                    ref={contentRef}
                    className={clsx(
                        'flex-1 flex flex-column md:flex-row flex-nowrap min-h-0 overflow-auto',
                        split && 'translate-workspace__content--split',
                        contentClassName
                    )}
                >
                    {children}
                </div>
                {openSide && (
                    <>
                        <div
                            className="translate-workspace__backdrop absolute inset-0"
                            role="presentation"
                            onClick={() => closePicker()}
                        />
                        <LanguagePicker
                            // A new list for the other side: its search and custom language start empty.
                            key={openSide}
                            id={pickerId}
                            side={openSide}
                            value={languages[openSide]}
                            quick={languages.quick[openSide]}
                            recent={languages.recent[openSide]}
                            custom={languages.custom}
                            onChoose={handleChoose}
                            onRemoveCustom={languages.removeCustomLanguage}
                            onClose={() => closePicker()}
                        />
                    </>
                )}
            </div>
        </div>
    );
    // Always in the same place, aside or not: what the content holds is never drawn anew for a list that comes or goes.
    return (
        <div className="flex-1 flex flex-nowrap min-h-0 min-w-0">
            {aside}
            {workspace}
        </div>
    );
};
