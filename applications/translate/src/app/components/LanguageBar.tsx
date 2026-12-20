import type { ReactNode } from 'react';
import { memo, useEffect, useRef } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';

import type { LanguageSelection, LanguageSide } from '../hooks/useLanguageSelection';
import { useOverflowEdges } from '../hooks/useOverflowEdges';
import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import { AUTO_DETECT, getLanguageDisplayName, isCustomLanguage } from '../lib/languages';
import { getUiLocale } from '../lib/uiLanguage';
import { IconArrowSwapHorizontal, IconChevronDown, IconChevronUp, IconPenSparkle, IconSparkle } from './icons';

import './LanguageBar.scss';

interface SideProps {
    label: string;
    value: SourceLanguage;
    options: { value: SourceLanguage; name: string }[];
    isOpen: boolean;
    pickerId: string;
    onChoose: (value: SourceLanguage) => void;
    /** The element is the one to return focus to when it closes. */
    onToggle: (trigger: HTMLElement) => void;
    className: string;
    children?: ReactNode;
}

const Side = ({ label, value, options, isOpen, pickerId, onChoose, onToggle, className, children }: SideProps) => {
    const selectedRef = useRef<HTMLButtonElement>(null);
    const tabsRef = useRef<HTMLDivElement>(null);
    const edges = useOverflowEdges(tabsRef);
    const selectedName = options.find((option) => option.value === value)?.name ?? '';
    const moreLabel = c('Action').t`More languages`;

    // The shortcuts scroll sideways when there is no room for all of them: keep the chosen one in view. It is there
    // at once when the bar appears, and slides in when the language changes, as the stylesheet has it.
    const isShownRef = useRef(false);
    useEffect(() => {
        selectedRef.current?.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: isShownRef.current ? 'auto' : 'instant',
        });
        isShownRef.current = true;
    }, [value]);

    return (
        <div
            className={clsx('translate-languages__side flex-1 flex flex-nowrap items-center gap-1 min-w-0', className)}
        >
            <div
                ref={tabsRef}
                className={clsx(
                    'translate-languages__tabs flex flex-nowrap min-w-0',
                    edges.start && 'translate-languages__tabs--more-before',
                    edges.end && 'translate-languages__tabs--more-after'
                )}
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- buttons, not form fields: a <fieldset> brings a border, a padding and a minimum width to undo
                role="group"
                aria-label={label}
            >
                {options.map((option) => (
                    <button
                        key={option.value}
                        ref={option.value === value ? selectedRef : undefined}
                        type="button"
                        className="translate-languages__tab shrink-0 inline-flex flex-nowrap items-center gap-1 lumo-label-large"
                        aria-pressed={option.value === value}
                        onClick={() => onChoose(option.value)}
                    >
                        {option.value === AUTO_DETECT && <IconSparkle className="shrink-0" />}
                        {isCustomLanguage(option.value) && <IconPenSparkle className="shrink-0" />}
                        {option.name}
                    </button>
                ))}
            </div>
            <button
                type="button"
                className="translate-languages__current items-center gap-1 min-w-0 lumo-label-large"
                aria-label={`${label}: ${selectedName}`}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-controls={isOpen ? pickerId : undefined}
                onClick={(event) => onToggle(event.currentTarget)}
            >
                {value === AUTO_DETECT && <IconSparkle className="shrink-0" />}
                {isCustomLanguage(value) && <IconPenSparkle className="shrink-0" />}
                <span className="text-ellipsis">{selectedName}</span>
                {isOpen ? <IconChevronUp className="shrink-0" /> : <IconChevronDown className="shrink-0" />}
            </button>
            {/* No tooltip over the list while it is open: it would cover the search field. */}
            <Tooltip originalPlacement="bottom" title={moreLabel} isOpen={isOpen ? false : undefined}>
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="translate-languages__more shrink-0"
                    aria-label={`${label}: ${moreLabel}`}
                    aria-haspopup="dialog"
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? pickerId : undefined}
                    onClick={(event) => onToggle(event.currentTarget)}
                >
                    {isOpen ? <IconChevronUp /> : <IconChevronDown />}
                </Button>
            </Tooltip>
            {children}
        </div>
    );
};

interface Props {
    languages: LanguageSelection;
    detectedLanguage?: LanguageCode;
    onChooseSource: (source: SourceLanguage) => void;
    onChooseTarget: (target: Language) => void;
    canSwap: boolean;
    onSwap: () => void;
    openSide?: LanguageSide;
    pickerId: string;
    onToggleSide: (side: LanguageSide, trigger: HTMLElement) => void;
    split?: boolean;
    children?: ReactNode;
}

export const LanguageBar = memo(
    ({
        languages,
        detectedLanguage,
        onChooseSource,
        onChooseTarget,
        canSwap,
        onSwap,
        openSide,
        pickerId,
        onToggleSide,
        split = false,
        children,
    }: Props) => {
        const uiLocale = getUiLocale();
        const { source, target, quick } = languages;

        const detectedName =
            source === AUTO_DETECT && detectedLanguage ? getLanguageDisplayName(detectedLanguage, uiLocale) : undefined;
        const autoLabel = detectedName
            ? // translator: shown in place of "Auto" once the language is known, e.g. "French (detected)"
              c('Label').t`${detectedName} (detected)`
            : // translator: the choice to have the language of the text detected automatically. Keep it to one short word.
              c('Label').t`Auto`;

        const toOptions = (list: typeof quick.source) =>
            list.map((language) => ({ value: language, name: getLanguageDisplayName(language, uiLocale) }));

        return (
            <div
                className={clsx(
                    'translate-languages relative flex flex-nowrap shrink-0 border-bottom lumo-border',
                    split && 'translate-languages--split'
                )}
            >
                <Side
                    label={c('Label').t`Translate from`}
                    value={source}
                    options={[{ value: AUTO_DETECT, name: autoLabel }, ...toOptions(quick.source)]}
                    isOpen={openSide === 'source'}
                    pickerId={pickerId}
                    onChoose={onChooseSource}
                    onToggle={(trigger) => onToggleSide('source', trigger)}
                    className="translate-languages__side--source"
                />
                {canSwap && (
                    <div className="translate-languages__swap flex items-center">
                        <Tooltip originalPlacement="bottom" title={c('Action').t`Swap languages`}>
                            <Button
                                icon
                                shape="outline"
                                className="translate-languages__swap-button radius-full lumo-bg-panel"
                                onClick={onSwap}
                                aria-label={c('Action').t`Swap languages`}
                            >
                                <IconArrowSwapHorizontal size={5} />
                            </Button>
                        </Tooltip>
                    </div>
                )}
                <Side
                    label={c('Label').t`Translate to`}
                    value={target}
                    options={toOptions(quick.target)}
                    isOpen={openSide === 'target'}
                    pickerId={pickerId}
                    // The target side has no "Auto", so a language is always chosen.
                    onChoose={(value) => value !== AUTO_DETECT && onChooseTarget(value)}
                    onToggle={(trigger) => onToggleSide('target', trigger)}
                    className="translate-languages__side--target"
                >
                    {children && (
                        <div className="translate-languages__end flex flex-nowrap items-center shrink-0 ml-auto">
                            {children}
                        </div>
                    )}
                </Side>
            </div>
        );
    }
);
LanguageBar.displayName = 'LanguageBar';
