import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import TextAreaTwo from '@proton/components/components/v2/input/TextArea';

import type { Formality, Gender, TranslationStyle, TranslationType } from '../lib/translationStyle';
import { CONTEXT_MAX_LENGTH, DEFAULT_STYLE, isDefaultStyle } from '../lib/translationStyle';
import { OptionGroup } from './OptionGroup';
import { IconCheck, IconSliders } from './icons';

import './StyleSettings.scss';

interface ChoiceGroupProps<V extends string> {
    label: string;
    value: V;
    choices: { value: V; label: string }[];
    onChange: (value: V) => void;
}

/** Native radio inputs keep keyboard and screen reader behaviour. */
const ChoiceGroup = <V extends string>({ label, value, choices, onChange }: ChoiceGroupProps<V>) => {
    const name = useId();

    return (
        <fieldset className="m-0 p-0 border-none min-w-0">
            <legend className="px-3 py-1 lumo-body-small lumo-color-glyph-mid">{label}</legend>
            <div className="flex flex-column">
                {choices.map((choice) => {
                    const isChosen = choice.value === value;
                    return (
                        <label
                            key={choice.value}
                            className={clsx(
                                'translate-style__choice flex flex-nowrap items-center justify-space-between gap-2 px-3 py-2 lumo-color-glyph',
                                isChosen ? 'lumo-title-small' : 'lumo-body-medium'
                            )}
                        >
                            <input
                                type="radio"
                                className="sr-only"
                                name={name}
                                value={choice.value}
                                checked={isChosen}
                                onChange={() => onChange(choice.value)}
                            />
                            {choice.label}
                            {isChosen && <IconCheck className="shrink-0 lumo-color-glyph-brand-text" />}
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
};

interface Care {
    isCareful: boolean;
    onChange: (isCareful: boolean) => void;
    /** Set when the plan doesn't include careful translation: choosing it closes the settings and calls this. */
    onLocked?: () => void;
}

interface Props {
    style: TranslationStyle;
    /** Called once, with everything that was changed, when the settings close. */
    onChange: (style: TranslationStyle) => void;
    care?: Care;
}

/**
 * What is changed applies when the settings close, not option by option or word by word of the context: each
 * change would translate the text again.
 */
export const StyleSettings = ({ style: applied, onChange: onApply, care }: Props) => {
    const { anchorRef, isOpen, open, close } = usePopperAnchor<HTMLButtonElement>();
    const [draft, setDraft] = useState<TranslationStyle>();
    const [carefulDraft, setCarefulDraft] = useState<boolean>();
    const style = draft ?? applied;
    const isCareful = carefulDraft ?? care?.isCareful ?? false;
    const onChange = setDraft;
    const applyRef = useRef(() => {});
    applyRef.current = () => {
        // Both at once: a document is translated again once for the two.
        if (draft !== undefined && JSON.stringify(draft) !== JSON.stringify(applied)) {
            onApply(draft);
        }
        if (care && carefulDraft !== undefined && carefulDraft !== care.isCareful) {
            care.onChange(carefulDraft);
        }
        setDraft(undefined);
        setCarefulDraft(undefined);
    };
    const handleToggle = () => {
        if (isOpen) {
            applyRef.current();
            close();
        } else {
            open();
        }
    };
    const titleId = useId();
    const contextId = useId();
    const contentRef = useRef<HTMLDivElement>(null);

    // The field is as high as its text, up to the few lines its style allows, then it scrolls. Measured rather
    // than counted in rows: the lines wrap, and the field's padding is not a whole number of them.
    const contextRef = useRef<HTMLTextAreaElement>(null);
    useLayoutEffect(() => {
        const field = contextRef.current;
        if (field) {
            field.style.blockSize = 'auto';
            const borders = field.offsetHeight - field.clientHeight;
            field.style.blockSize = `${field.scrollHeight + borders}px`;
        }
    }, [style.context, isOpen]);

    // Text selected with the mouse can end outside the settings: the click that follows is then on the page,
    // which would close them. A press that started inside doesn't.
    const pressedInside = useRef(false);
    useEffect(() => {
        if (!isOpen) {
            return;
        }
        const handlePointerDown = (event: PointerEvent) => {
            pressedInside.current = event.target instanceof Node && !!contentRef.current?.contains(event.target);
        };
        const reset = () => {
            pressedInside.current = false;
        };
        document.addEventListener('pointerdown', handlePointerDown, { capture: true });
        // After the settings have seen the click, and before they see a key.
        document.addEventListener('click', reset);
        document.addEventListener('keydown', reset, { capture: true });
        return () => {
            reset();
            document.removeEventListener('pointerdown', handlePointerDown, { capture: true });
            document.removeEventListener('click', reset);
            document.removeEventListener('keydown', reset, { capture: true });
        };
    }, [isOpen]);
    const handleClose = useCallback(() => {
        if (!pressedInside.current) {
            applyRef.current();
            close();
        }
    }, [close]);
    const isCustomised = !isDefaultStyle(style) || isCareful;

    const genderChoices: { value: Gender; label: string }[] = [
        { value: 'unknown', label: c('Gender').t`Unknown` },
        { value: 'neutral', label: c('Gender').t`Neutral` },
        { value: 'feminine', label: c('Gender').t`Feminine` },
        { value: 'masculine', label: c('Gender').t`Masculine` },
    ];

    return (
        <>
            <Button
                ref={anchorRef}
                shape="ghost"
                size="small"
                className="inline-flex flex-nowrap items-center gap-2 lumo-color-glyph-mid"
                onClick={handleToggle}
                // The name is hidden where there is no room for it, and the dot that shows an option was
                // changed is only visual: the label says both.
                aria-label={isCustomised ? c('Action').t`Style, changed from the defaults` : c('Action').t`Style`}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
            >
                <span className="relative inline-flex shrink-0">
                    <IconSliders className="shrink-0" />
                    {isCustomised && <span className="translate-style__dot radius-full" />}
                </span>
                <span className="translate-style__label">{c('Action').t`Style`}</span>
            </Button>
            <Dropdown
                isOpen={isOpen}
                anchorRef={anchorRef}
                onClose={handleClose}
                originalPlacement="bottom-end"
                // Choosing an option keeps the settings open, and the arrow keys stay with the radio groups.
                autoClose={false}
                disableDefaultArrowNavigation
                size={{
                    width: '26rem',
                    // Follows its content: the context field grows as it is typed in.
                    height: DropdownSizeUnit.Dynamic,
                    maxWidth: DropdownSizeUnit.Viewport,
                    maxHeight: DropdownSizeUnit.Viewport,
                }}
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the element is Dropdown's: the role says what it is used as here
                role="dialog"
                aria-labelledby={titleId}
            >
                <div
                    ref={contentRef}
                    className="translate-style__panel flex flex-column gap-4 p-4 outline-none"
                    tabIndex={-1}
                >
                    <div className="flex flex-nowrap items-center justify-space-between gap-2">
                        <h2 id={titleId} className="m-0 lumo-title-medium lumo-color-glyph">
                            {c('Title').t`Style`}
                        </h2>
                        {isCustomised && (
                            <Button
                                shape="ghost"
                                size="small"
                                className="translate-style__reset shrink-0"
                                onClick={() => {
                                    onChange(DEFAULT_STYLE);
                                    if (care) {
                                        setCarefulDraft(false);
                                    }
                                    // The button goes away: the keyboard stays in the settings.
                                    contentRef.current?.focus();
                                }}
                            >
                                {c('Action').t`Reset`}
                            </Button>
                        )}
                    </div>

                    <section className="flex flex-column gap-1">
                        <h3 className="m-0 lumo-title-small lumo-color-glyph">{c('Title').t`Translation style`}</h3>
                        <div className="translate-style__columns">
                            <ChoiceGroup<TranslationType>
                                label={c('Label').t`Type`}
                                value={style.type}
                                onChange={(type) => onChange({ ...style, type })}
                                choices={[
                                    { value: 'natural', label: c('Translation type').t`Natural` },
                                    { value: 'literal', label: c('Translation type').t`Literal` },
                                ]}
                            />
                            <ChoiceGroup<Formality>
                                label={c('Label').t`Formality`}
                                value={style.formality}
                                onChange={(formality) => onChange({ ...style, formality })}
                                choices={[
                                    { value: 'standard', label: c('Formality').t`Standard` },
                                    { value: 'formal', label: c('Formality').t`Formal` },
                                    { value: 'informal', label: c('Formality').t`Informal` },
                                ]}
                            />
                        </div>
                    </section>

                    {care && (
                        <section className="flex flex-column gap-2 pt-4 border-top lumo-border">
                            <h3 className="m-0 lumo-title-small lumo-color-glyph">{c('Label').t`Speed`}</h3>
                            <OptionGroup<'quick' | 'careful'>
                                label={c('Label').t`Speed`}
                                hideLabel
                                value={isCareful ? 'careful' : 'quick'}
                                onChange={(value) => {
                                    if (value === 'careful' && care.onLocked) {
                                        applyRef.current();
                                        close();
                                        care.onLocked();
                                        return;
                                    }
                                    setCarefulDraft(value === 'careful');
                                }}
                                choices={[
                                    { value: 'quick', label: c('Translation speed').t`Quick` },
                                    { value: 'careful', label: c('Translation speed').t`Careful` },
                                ]}
                            />
                            <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                                {care.onLocked
                                    ? c('Info')
                                          .t`Careful takes several times longer, and makes fewer mistakes of meaning. Included with paid plans.`
                                    : c('Info')
                                          .t`Careful takes several times longer, and makes fewer mistakes of meaning.`}
                            </p>
                        </section>
                    )}

                    <section className="flex flex-column gap-1 pt-4 border-top lumo-border">
                        <h3 className="m-0 lumo-title-small lumo-color-glyph">{c('Title').t`Gender preferences`}</h3>
                        <div className="translate-style__columns">
                            <ChoiceGroup<Gender>
                                label={c('Label').t`Speaker`}
                                value={style.speaker}
                                onChange={(speaker) => onChange({ ...style, speaker })}
                                choices={genderChoices}
                            />
                            <ChoiceGroup<Gender>
                                label={c('Label').t`Addressee`}
                                value={style.addressee}
                                onChange={(addressee) => onChange({ ...style, addressee })}
                                choices={genderChoices}
                            />
                        </div>
                    </section>

                    <section className="flex flex-column gap-2 pt-4 border-top lumo-border">
                        <label htmlFor={contextId} className="lumo-title-small lumo-color-glyph">
                            {c('Label').t`Context`}
                        </label>
                        <TextAreaTwo
                            ref={contextRef}
                            id={contextId}
                            rows={1}
                            className="translate-style__context resize-none"
                            value={style.context}
                            onValue={(context) => onChange({ ...style, context })}
                            maxLength={CONTEXT_MAX_LENGTH}
                            placeholder={c('Placeholder').t`Brief context description`}
                            autoComplete="off"
                            dir="auto"
                        />
                    </section>
                </div>
            </Dropdown>
        </>
    );
};
