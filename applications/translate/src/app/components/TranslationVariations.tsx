import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import type { Language } from '../lib/languages';
import type { VariationPhrase } from '../lib/variations';
import { getSegments } from '../lib/variations';
import { Words } from './Words';
import { IconCheck, IconX } from './icons';

import './TranslationVariations.scss';

// The width of the card for a selection, which this one is a sibling of.
const CARD_WIDTH = 352;
const MARGIN = 8;

const getPlacement = (rect: DOMRect) => {
    const left = Math.min(Math.max(MARGIN, rect.left), window.innerWidth - CARD_WIDTH - MARGIN);
    // Below the phrase when it's in the top part of the screen, above it otherwise.
    return rect.bottom < window.innerHeight * 0.55
        ? { left, top: rect.bottom + MARGIN, maxHeight: window.innerHeight - rect.bottom - 2 * MARGIN }
        : {
              left,
              bottom: window.innerHeight - rect.top + MARGIN,
              maxHeight: rect.top - 2 * MARGIN,
          };
};

interface PhraseMenuProps {
    phrase: VariationPhrase;
    chosen: string;
    anchor: DOMRect;
    onChoose: (text: string) => void;
    onClose: () => void;
}

const PhraseMenu = ({ phrase, chosen, anchor, onChoose, onClose }: PhraseMenuProps) => {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const handlePointerDown = (event: PointerEvent) => {
            if (!(event.target instanceof Node && ref.current?.contains(event.target))) {
                onClose();
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [onClose]);

    const title = phrase.label ?? c('Title').t`Alternatives`;

    return createPortal(
        // Non-modal: the page stays usable, and Escape or a click outside closes it.
        // Less padding at the bottom: the last option brings its own, as the options do at the sides.
        <dialog
            ref={ref}
            open
            aria-label={title}
            className="translate-variations__menu fixed flex flex-column gap-3 px-4 pt-4 pb-1 radius-12 border lumo-border lumo-bg-panel-elevated lumo-elevation-3 overflow-auto"
            style={getPlacement(anchor)}
        >
            <Button
                icon
                shape="ghost"
                size="small"
                className="absolute top-0 right-0 m-2"
                onClick={onClose}
                aria-label={c('Action').t`Close`}
            >
                <IconX />
            </Button>
            <p className="m-0 pr-8 lumo-body-small lumo-color-glyph-mid">{title}</p>
            <ul className="translate-alternatives__list unstyled" aria-label={c('Label').t`Alternatives`}>
                {phrase.variants.map((variant) => {
                    const isChosen = variant.text === chosen;
                    return (
                        <li key={variant.text}>
                            <button
                                type="button"
                                className="translate-alternatives__option flex flex-nowrap items-start gap-2 w-full px-3 py-2 text-left lumo-color-glyph"
                                aria-pressed={isChosen}
                                onClick={() => onChoose(variant.text)}
                            >
                                <span className="flex flex-column flex-nowrap flex-1 min-w-0">
                                    <span className="lumo-label-medium" dir="auto">
                                        {variant.text}
                                    </span>
                                    {variant.note && (
                                        <span className="lumo-body-small lumo-color-glyph-mid">{variant.note}</span>
                                    )}
                                </span>
                                {isChosen && <IconCheck className="translate-alternatives__check shrink-0" />}
                            </button>
                        </li>
                    );
                })}
            </ul>
        </dialog>,
        document.body
    );
};

interface PhrasedTranslationProps {
    translation: string;
    language: Language;
    phrases: VariationPhrase[];
    choices: Record<number, string>;
    onChoose: (phraseIndex: number, text: string) => void;
}

export const PhrasedTranslation = ({ translation, language, phrases, choices, onChoose }: PhrasedTranslationProps) => {
    const [open, setOpen] = useState<{ phraseIndex: number; anchor: DOMRect }>();

    return (
        <>
            {getSegments(translation, phrases).map((segment, index) => {
                if (typeof segment === 'string') {
                    // oxlint-disable-next-line react/no-array-index-key -- segments have no other identity
                    return <Words key={index} text={segment} language={language} />;
                }
                const { phraseIndex } = segment;
                const text = choices[phraseIndex] ?? phrases[phraseIndex].text;
                const openMenu = (element: HTMLElement) =>
                    setOpen({ phraseIndex, anchor: element.getBoundingClientRect() });
                return (
                    // Not a <button>: a button is a box of its own, which sits lower than the text around it and
                    // can't wrap onto the next line. This is plain text that acts as a button.
                    <span
                        // oxlint-disable-next-line react/no-array-index-key -- segments have no other identity
                        key={index}
                        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- see above
                        role="button"
                        tabIndex={0}
                        className="translate-variations__phrase"
                        aria-expanded={open?.phraseIndex === phraseIndex}
                        aria-haspopup="dialog"
                        onClick={(event) => openMenu(event.currentTarget)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                openMenu(event.currentTarget);
                            }
                        }}
                    >
                        {text}
                    </span>
                );
            })}
            {open && (
                <PhraseMenu
                    phrase={phrases[open.phraseIndex]}
                    chosen={choices[open.phraseIndex] ?? phrases[open.phraseIndex].text}
                    anchor={open.anchor}
                    onChoose={(text) => {
                        onChoose(open.phraseIndex, text);
                        setOpen(undefined);
                    }}
                    onClose={() => setOpen(undefined)}
                />
            )}
        </>
    );
};

interface StatusProps {
    status?: 'loading' | 'done' | 'error';
    hasPhrases: boolean;
}

export const VariationsStatus = ({ status, hasPhrases }: StatusProps) => {
    if (status === 'loading') {
        return (
            <p className="flex flex-nowrap items-center gap-2 m-0 mt-3 lumo-body-small lumo-color-glyph-mid">
                <CircleLoader size="small" className="shrink-0" />
                {c('Info').t`Getting alternatives…`}
            </p>
        );
    }
    if (status === 'error') {
        return (
            <p className="m-0 mt-3 lumo-body-small lumo-color-signal-danger">
                {c('Error').t`Alternatives couldn't be found for this translation. Try again.`}
            </p>
        );
    }
    if (!hasPhrases) {
        return null;
    }
    return (
        <p className="m-0 mt-3 lumo-body-small lumo-color-glyph-mid">
            {c('Info').t`Choose an underlined phrase to word it differently.`}
        </p>
    );
};

interface AlternativesProps {
    options: { index: number; text: string; isChosen: boolean }[];
    onChoose: (index: number) => void;
}

/** Choosing one puts it in place of the translation; the first is the translation itself, to go back to. */
export const AlternativesList = ({ options, onChoose }: AlternativesProps) => {
    const titleId = useId();

    return (
        <section className="translate-alternatives flex flex-column flex-nowrap gap-1 mt-4">
            <h3 id={titleId} className="m-0 lumo-label-medium lumo-color-glyph-mid">
                {c('Title').t`Alternatives`}
            </h3>
            <ul className="translate-alternatives__list unstyled" aria-labelledby={titleId}>
                {options.map(({ index, text, isChosen }) => (
                    <li key={index}>
                        <button
                            type="button"
                            className="translate-alternatives__option flex flex-nowrap items-start gap-2 w-full px-3 py-2 text-left lumo-body-medium lumo-color-glyph"
                            aria-pressed={isChosen}
                            onClick={() => onChoose(index)}
                        >
                            <span className="flex-1 min-w-0" dir="auto">
                                {text}
                            </span>
                            {isChosen && <IconCheck className="translate-alternatives__check shrink-0" />}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
};
