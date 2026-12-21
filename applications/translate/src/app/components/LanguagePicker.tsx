import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import type { LanguageSide } from '../hooks/useLanguageSelection';
import type { CustomLanguage, Language, SourceLanguage } from '../lib/languages';
import {
    AUTO_DETECT,
    CUSTOM_LANGUAGE_MAX_LENGTH,
    LANGUAGE_CODES,
    createCustomLanguage,
    getEnglishLanguageName,
    getLanguageDisplayName,
    isSameLanguage,
    normalizeLanguageName,
} from '../lib/languages';
import { getUiLocale } from '../lib/uiLanguage';
import { IconCheck, IconHistory, IconPenSparkle, IconSearch, IconSparkle, IconX } from './icons';

import './LanguagePicker.scss';

interface Props {
    id: string;
    side: LanguageSide;
    value: SourceLanguage;
    quick: Language[];
    recent: Language[];
    custom: CustomLanguage[];
    onChoose: (language: SourceLanguage, isFromSearch: boolean) => void;
    onRemoveCustom: (language: CustomLanguage) => void;
    onClose: () => void;
}

interface Item<L extends Language = Language> {
    language: L;
    name: string;
    searchText: string;
}

// None for formality: the style settings have it.
const getExamples = () =>
    [
        // translator: an example of a custom language to add: French as written in Switzerland. Any regional variant will do.
        c('Custom language example').t`Swiss French`,
        // translator: an example of a custom language to add: the Romance language spoken in the Swiss canton of Graubünden, one of Switzerland's four national languages. Use its usual name in your language, e.g. "Romanche" in French.
        c('Custom language example').t`Romansh`,
        // translator: an example of a custom language to add: the language of ancient Rome
        c('Custom language example').t`Latin`,
        // translator: an example of a custom language to add: Japanese written in Latin letters (romaji) instead of Japanese script. Keep the parentheses.
        c('Custom language example').t`Japanese (in Romaji)`,
        // translator: an example of a custom style to add: text written as in Shakespeare's plays
        c('Custom language example').t`Shakespearean English`,
        // translator: an example of a custom style to add: the slang of young people born around 2000 to 2010
        c('Custom language example').t`Gen Z Slang`,
        // translator: an example of a custom style to add: text rewritten in short, simple words. Name it after the language of the interface, e.g. "Français simple".
        c('Custom language example').t`Plain English`,
        // translator: an example of a custom style to add: the buzzword-heavy language of office emails and business meetings, e.g. "circle back", "leverage synergies". Keep it to one short word.
        c('Custom language example').t`Corporate`,
        // translator: an example of a custom style to add: text written as a pirate would say it
        c('Custom language example').t`Pirate`,
        // translator: an example of a custom style to add: text told with emoji only
        c('Custom language example').t`Emoji`,
    ]
        .map(createCustomLanguage)
        .filter((language) => language !== undefined);

const Section = ({ title, children }: { title?: string; children: ReactNode }) => (
    <section className="flex flex-column flex-nowrap gap-2">
        {title && <h3 className="translate-picker__heading m-0 lumo-label-medium lumo-color-glyph-mid">{title}</h3>}
        {children}
    </section>
);

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; isDefault?: boolean };

const Chip = ({ icon, isDefault, children, ...rest }: ChipProps) => (
    <button
        type="button"
        className="translate-picker__chip inline-flex flex-nowrap items-center gap-2 max-w-full px-3 py-1 border lumo-border-control radius-full lumo-label-large text-left"
        data-option
        data-default={isDefault || undefined}
        {...rest}
    >
        {icon}
        <span className="translate-picker__name">{children}</span>
    </button>
);

export const LanguagePicker = ({
    id,
    side,
    value,
    quick,
    recent,
    custom,
    onChoose,
    onRemoveCustom,
    onClose,
}: Props) => {
    const uiLocale = getUiLocale();
    const listRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const [search, setSearch] = useState('');
    // The search field has the focus when the list opens.
    const [isSearchFocused, setIsSearchFocused] = useState(true);

    // Escape closes the list wherever the focus is: it can be outside the list, after a click on the bar.
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    useEffect(() => {
        const handleKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key === 'Escape') {
                onCloseRef.current();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    const [items, customItems] = useMemo(() => {
        const toItem = <L extends Language>(language: L): Item<L> => {
            const name = getLanguageDisplayName(language, uiLocale);
            return {
                language,
                name,
                searchText: normalizeLanguageName(`${name} ${getEnglishLanguageName(language)} ${language}`),
            };
        };
        const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, uiLocale);
        return [LANGUAGE_CODES.map(toItem).sort(byName), custom.map(toItem).sort(byName)];
    }, [uiLocale, custom]);

    // translator: the choice to have the language of the text detected automatically. Keep it to one short word.
    const autoLabel = c('Label').t`Auto`;
    const query = normalizeLanguageName(search);
    const matches = query ? items.filter((item) => item.searchText.includes(query)) : items;
    const customMatches = query ? customItems.filter((item) => item.searchText.includes(query)) : customItems;
    // Also found by what it does.
    const autoSearchText = normalizeLanguageName(`${autoLabel} ${c('Label').t`Detect language`}`);
    const showsAuto = side === 'source' && (!query || autoSearchText.includes(query));

    // What was typed, unless it names a language there is already: "german" is German.
    const typed = createCustomLanguage(search);
    const known = typed
        ? [...items, ...customItems].find(
              (item) =>
                  isSameLanguage(item.language, typed) ||
                  normalizeLanguageName(item.name) === normalizeLanguageName(getEnglishLanguageName(typed))
          )?.language
        : undefined;
    const newCustom = known ? undefined : typed;
    const newCustomName = newCustom ? getLanguageDisplayName(newCustom, uiLocale) : '';

    const enterChoice = query
        ? (known ?? (showsAuto ? AUTO_DETECT : (matches[0] ?? customMatches[0])?.language) ?? newCustom)
        : undefined;
    const highlighted = isSearchFocused ? enterChoice : undefined;

    useEffect(() => {
        listRef.current?.querySelector('[data-default]')?.scrollIntoView({ block: 'nearest' });
    }, [highlighted]);

    // The shortcuts above the lists are only shown on narrow screens: a hidden button can't take the focus.
    const getOptions = () =>
        Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-option]') ?? []).filter(
            (button) => button.getClientRects().length > 0
        );

    const handleSearchKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            getOptions()[0]?.focus();
        } else if (event.key === 'Enter') {
            event.preventDefault();
            if (enterChoice) {
                onChoose(enterChoice, true);
            }
        }
    };

    const handleListKeyDown = (event: KeyboardEvent) => {
        const options = getOptions();
        const index = options.findIndex((option) => option === document.activeElement);
        if (index === -1) {
            return;
        }
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            options[Math.min(index + 1, options.length - 1)]?.focus();
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (index === 0) {
                searchRef.current?.focus();
            } else {
                options[index - 1]?.focus();
            }
        } else if (event.key === 'Home') {
            event.preventDefault();
            options[0]?.focus();
        } else if (event.key === 'End') {
            event.preventDefault();
            options.at(-1)?.focus();
        }
    };

    const removeCustom = (language: CustomLanguage) => {
        onRemoveCustom(language);
        // The button that had the focus is gone with its language.
        searchRef.current?.focus();
    };

    const renderMark = (language: SourceLanguage, isCustom: boolean) => {
        if (language === value) {
            return <IconCheck />;
        }
        if (language === AUTO_DETECT) {
            return <IconSparkle />;
        }
        if (isCustom) {
            return <IconPenSparkle />;
        }
        return recent.includes(language) ? <IconHistory alt={c('Info').t`Recently used`} /> : null;
    };

    const renderOption = (language: SourceLanguage, name: string, onRemove?: () => void) => (
        // The plate is the row's, so a language and the cross that removes it read as one button.
        <li
            key={language}
            className="translate-picker__row flex flex-nowrap items-center"
            data-selected={language === value || undefined}
            data-default={language === highlighted || undefined}
        >
            <button
                type="button"
                className="translate-picker__option flex-1 flex flex-nowrap items-center gap-2 min-w-0 lumo-body-large"
                aria-pressed={language === value}
                onClick={() => onChoose(language, false)}
                data-option
            >
                <span className="translate-picker__mark flex shrink-0">{renderMark(language, !!onRemove)}</span>
                <span className="translate-picker__name">{name}</span>
            </button>
            {onRemove && (
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="translate-picker__remove shrink-0 mr-1"
                    onClick={onRemove}
                    // translator: on the button that removes a custom language from the list, e.g. Remove Swiss German
                    aria-label={c('Action: custom language').t`Remove ${name}`}
                >
                    <IconX />
                </Button>
            )}
        </li>
    );

    const customSection = customMatches.length > 0 && (
        <Section key="custom" title={c('Title').t`Your languages and styles`}>
            <ul className="translate-picker__grid unstyled m-0">
                {customMatches.map((item) => renderOption(item.language, item.name, () => removeCustom(item.language)))}
            </ul>
        </Section>
    );
    const languageSection = (showsAuto || matches.length > 0) && (
        <Section key="languages" title={!query && customSection ? c('Title').t`All languages` : undefined}>
            <ul className="translate-picker__grid unstyled m-0">
                {showsAuto && renderOption(AUTO_DETECT, autoLabel)}
                {matches.map((item) => renderOption(item.language, item.name))}
            </ul>
        </Section>
    );
    const sections = query ? [languageSection, customSection] : [customSection, languageSection];

    const examples = query
        ? []
        : getExamples().filter((language) => !customItems.some((item) => isSameLanguage(item.language, language)));

    const searchLabel = c('Placeholder').t`Search or add a language or style`;
    const penMark = <IconPenSparkle className="translate-picker__chip-mark shrink-0" />;

    return (
        <div
            id={id}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a panel laid out under the bar: a <dialog> is placed and styled by the browser
            role="dialog"
            aria-label={side === 'source' ? c('Label').t`Translate from` : c('Label').t`Translate to`}
            className={`translate-picker translate-picker--${side} absolute flex flex-column flex-nowrap border-bottom lumo-border lumo-bg-panel lumo-elevation-3`}
        >
            {/* No button to leave the list here: the arrow in the bar that opened it closes it, as Escape does. */}
            <div className="flex flex-nowrap items-center shrink-0 px-4 md:px-6 py-2 border-bottom lumo-border">
                <div className="relative flex flex-nowrap items-center flex-1 min-w-0">
                    <IconSearch className="translate-picker__search-icon absolute" />
                    <input
                        ref={searchRef}
                        type="search"
                        className="translate-picker__search flex-1 min-w-0 py-2 pr-2 border-none lumo-body-large lumo-color-glyph"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        onFocus={() => setIsSearchFocused(true)}
                        onBlur={() => setIsSearchFocused(false)}
                        maxLength={CUSTOM_LANGUAGE_MAX_LENGTH}
                        placeholder={searchLabel}
                        aria-label={searchLabel}
                        autoComplete="off"
                        spellCheck={false}
                        autoFocus
                    />
                </div>
            </div>

            {/* The lists have no tab stop of their own: without this, a scrollable area would take one. */}
            {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the keys come from the buttons inside: the area is not a control itself */}
            <div
                ref={listRef}
                className="translate-picker__lists flex flex-column flex-nowrap gap-4 min-h-0 overflow-auto px-4 md:px-6 py-4"
                tabIndex={-1}
                onKeyDown={handleListKeyDown}
            >
                {!query && quick.length > 0 && (
                    <ul className="translate-picker__quick unstyled m-0 flex-wrap gap-2">
                        {quick.map((language) => (
                            <li key={language}>
                                <Chip aria-pressed={language === value} onClick={() => onChoose(language, false)}>
                                    {getLanguageDisplayName(language, uiLocale)}
                                </Chip>
                            </li>
                        ))}
                    </ul>
                )}
                {sections}
                {examples.length > 0 && (
                    <Section
                        title={c('Title').t`Can't find it? Type any language, dialect, or style, or try one of these:`}
                    >
                        <ul className="unstyled m-0 flex flex-wrap gap-2">
                            {examples.map((language) => (
                                <li key={language}>
                                    <Chip icon={penMark} onClick={() => onChoose(language, false)}>
                                        {getLanguageDisplayName(language, uiLocale)}
                                    </Chip>
                                </li>
                            ))}
                        </ul>
                    </Section>
                )}
                {newCustom && (
                    <Section title={c('Title').t`Add as a custom language or style`}>
                        <div className="flex flex-wrap items-center gap-2">
                            <Chip
                                icon={penMark}
                                isDefault={newCustom === highlighted}
                                onClick={() => onChoose(newCustom, false)}
                                // translator: makes a custom language or style of what was typed in the search field, e.g. Add “Pirate” as a custom language or style
                                aria-label={c('Action').t`Add “${newCustomName}” as a custom language or style`}
                                aria-describedby={`${id}-custom-note`}
                            >
                                {newCustomName}
                            </Chip>
                            <span id={`${id}-custom-note`} className="lumo-body-small lumo-color-glyph-mid">
                                {c('Info').t`Not a listed language: results may vary.`}
                            </span>
                        </div>
                    </Section>
                )}
                {!enterChoice && query && (
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{c('Info').t`No language found.`}</p>
                )}
            </div>
        </div>
    );
};
