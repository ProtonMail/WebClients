import type {
    ChangeEvent,
    CompositionEvent,
    FormEvent,
    ForwardRefRenderFunction,
    KeyboardEvent,
    MutableRefObject,
    ReactNode,
    SyntheticEvent,
} from 'react';
import { Fragment, forwardRef, useEffect, useMemo, useRef } from 'react';

import { c } from 'ttag';

import useElementRect from '@proton/hooks/useElementRect';

import { Input } from '../Input/Input';

// Japanese input methods type full-width digits and letters by default: NFKC turns １ into 1
const getIsValidValue = (rawValue: string, type: TotpInputProps['type']) => {
    const value = rawValue.normalize('NFKC');
    if (type === 'number') {
        return /[0-9]/.test(value);
    }
    return /[0-9A-Za-z]/.test(value);
};

// Input methods (e.g. ibus or fcitx on Linux) send composition input events, also empty ones on focus.
// Invalid ones, like pinyin, are applied on compositionend instead, so they can't clear a digit or move the focus.
const getIsComposing = (event: SyntheticEvent) => (event.nativeEvent as InputEvent).isComposing;

// Android keyboards and input methods like Japanese or Vietnamese Telex keep composing until space, Enter or blur,
// so a composed valid value is applied right away instead of being reset by the controlled input.
const getIsPendingComposition = (event: ChangeEvent<HTMLInputElement>, type: TotpInputProps['type']) =>
    getIsComposing(event) && !getIsValidValue(event.target.value, type);

type TotpInputProps = {
    length: number;
    value: string;
    id?: string;
    error?: ReactNode | boolean;
    onValue: (value: string) => void;
    type?: 'number' | 'alphabet';
    inputType?: string;
    disableChange?: boolean;
    autoFocus?: boolean;
    autoComplete?: 'one-time-code';
    centerDivider?: boolean;
    /**
     * Names the group of digit inputs, e.g. the label id that InputField passes down.
     * Kept off the individual inputs so each one keeps its own "Digit N" name.
     */
    'aria-labelledby'?: string;
};

const size = {
    padding: 12,
    fontSize: 24,
    width: 48,
    minWidth: 34,
    height: 56,
    elementMargin: 12,
    dividerMargin: 24,
};

const ratios = {
    elementMargin: size.elementMargin / size.width,
    dividerMargin: size.dividerMargin / size.width,
    fontSize: size.fontSize / size.width,
    height: size.height / size.width,
};

const space = ' ';

const TotpInputBase: ForwardRefRenderFunction<HTMLInputElement, TotpInputProps> = (
    {
        value = '',
        length,
        onValue,
        id,
        type = 'number',
        inputType,
        disableChange,
        autoFocus,
        autoComplete,
        error,
        centerDivider = true,
        'aria-labelledby': ariaLabelledBy,
        ...rest
    }: TotpInputProps,
    focusRef
) => {
    const divRef = useRef<HTMLDivElement>(null);
    const rect = useElementRect(divRef);
    const list = useMemo(() => [...Array(length).keys()], [length]);
    const splitValues = value.split('');
    const values = list.map((_, i) => {
        const value = splitValues[i]?.[0] || space;
        if (!getIsValidValue(value, type)) {
            return space;
        }
        return value;
    });
    const refArray = useRef<(HTMLInputElement | null)[]>([]);

    const focus = (i: number) => {
        const el = refArray.current?.[i];
        el?.focus?.();
    };

    useEffect(() => {
        if (refArray.current.length !== list.length) {
            refArray.current = refArray.current.slice(0, list.length);
        }
    }, [list.length]);

    const handleMultipleValues = (multipleValues: string, i: number) => {
        const result = multipleValues
            .normalize('NFKC')
            .replaceAll(/\s+/g, '')
            .slice(0, list.length - i)
            .split('')
            .filter((pastedValue) => {
                const value = pastedValue[0];
                return getIsValidValue(value, type);
            });
        if (!result.length) {
            return;
        }
        const newValues = [...values];
        newValues.splice(i, result.length, ...result);
        focus(Math.min(i + result.length, length - 1));
        onValue(newValues.join(''));
    };

    const centerIndex = centerDivider ? Math.round(list.length / 2) : -1;
    const focusIndex = Math.min(value.trim().length, length - 1);

    const marginCount = Math.max(centerDivider ? length - 2 : length - 1, 0);
    const available = Math.max(rect?.width || 0, 0);

    // Solve for inputWidth so inputs + proportional margins + divider fill `available` without overflow:
    // available = length*w + marginCount*(w*ratios.elementMargin) + (centerDivider ? w*ratios.dividerMargin : 0)
    const divisor = length + marginCount * ratios.elementMargin + (centerDivider ? ratios.dividerMargin : 0);
    const inputWidth = available > 0 ? Math.floor(available / divisor) : size.minWidth;
    const marginWidth = Math.floor(inputWidth * ratios.elementMargin);
    const dividerWidth = Math.floor(inputWidth * ratios.dividerMargin);
    const inputHeight = Math.floor(inputWidth * ratios.height);
    const fontSize = Math.floor(inputWidth * ratios.fontSize);

    // Distribute sub-pixel remainder evenly across gaps so total fills available exactly.
    const totalRendered = length * inputWidth + marginCount * marginWidth + (centerDivider ? dividerWidth : 0);
    const gapCount = Math.max(length - 1, 0);
    const remainder = Math.max(0, available - totalRendered);
    const gapBonus = gapCount > 0 ? remainder / gapCount : 0;
    const roundedMarginWidth = marginWidth + gapBonus;
    const roundedDividerWidth = dividerWidth + (centerDivider ? gapBonus : 0);

    // Force LTR because it's recommended to enter digits in this order
    return (
        <div
            className="flex flex-nowrap"
            dir="ltr"
            ref={divRef}
            role={ariaLabelledBy ? 'group' : undefined}
            aria-labelledby={ariaLabelledBy}
        >
            {list.map((_, i) => {
                const value = values[i].trim();
                const isValidValue = getIsValidValue(value, type);
                const digit = i + 1;
                return (
                    // eslint-disable-next-line react/no-array-index-key
                    <Fragment key={i}>
                        {i === centerIndex && (
                            <div
                                style={{
                                    minWidth: `${roundedDividerWidth}px`,
                                    width: `${roundedDividerWidth}px`,
                                }}
                            />
                        )}
                        <Input
                            autoFocus={i === focusIndex ? autoFocus : undefined}
                            id={(() => {
                                if (!id) {
                                    return;
                                }
                                if (i === 0) {
                                    return id;
                                }
                                return `${id}-${i}`;
                            })()}
                            containerProps={{
                                style: {
                                    width: `${inputWidth}px`,
                                    minWidth: `${inputWidth}px`,
                                    height: `${inputHeight}px`,
                                    fontSize: `${fontSize}px`,
                                    ...(i !== length - 1 && i !== centerIndex - 1
                                        ? { marginRight: `${roundedMarginWidth}px` }
                                        : undefined),
                                },
                            }}
                            type={inputType ?? (type === 'number' ? 'tel' : 'text')}
                            inputMode={type === 'number' ? 'numeric' : undefined}
                            inputClassName="text-center p-0 shrink-0"
                            error={error}
                            aria-label={c('Info').t`Enter verification code. Digit ${digit}.`}
                            autoComplete={i === 0 ? autoComplete : undefined}
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck="false"
                            ref={(ref) => {
                                refArray.current[i] = ref;
                                if (focusRef && focusIndex === i) {
                                    if (typeof focusRef === 'function') {
                                        focusRef(ref);
                                    } else {
                                        (focusRef as MutableRefObject<HTMLInputElement | null>).current = ref;
                                    }
                                }
                            }}
                            value={value}
                            onFocus={(event) => {
                                event.currentTarget.select();
                            }}
                            onPaste={(event) => {
                                handleMultipleValues(event.clipboardData?.getData('text/plain') || '', i);
                                event.preventDefault();
                            }}
                            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                                switch (event.key) {
                                    case 'ArrowLeft':
                                        event.preventDefault();
                                        focus(i - 1);
                                        break;
                                    case 'ArrowRight':
                                        event.preventDefault();
                                        focus(i + 1);
                                        break;
                                    case 'Backspace':
                                        if (disableChange) {
                                            return;
                                        }
                                        // onChange doesn't trigger on empty values, or when backspacing the left-most selection
                                        const targetIndex = i - 1;
                                        if (
                                            targetIndex >= 0 &&
                                            (event.currentTarget.selectionStart !== 0 ||
                                                event.currentTarget.selectionEnd !== 0)
                                        ) {
                                            return;
                                        }
                                        event.preventDefault();
                                        const newValues = [...values];
                                        newValues[targetIndex] = space;
                                        focus(targetIndex);
                                        onValue(newValues.join(''));
                                        break;
                                }
                            }}
                            onInput={(event: FormEvent<HTMLInputElement>) => {
                                if (disableChange || getIsComposing(event)) {
                                    return;
                                }
                                // onChange won't trigger if the values are the same
                                if (value && event.currentTarget.value === value) {
                                    focus(i + 1);
                                }
                            }}
                            onCompositionEnd={(event: CompositionEvent<HTMLInputElement>) => {
                                if (disableChange) {
                                    return;
                                }
                                // Autofill extensions dispatch plain compositionend events without data
                                handleMultipleValues(event.data ?? '', i);
                            }}
                            onChange={(event) => {
                                if (disableChange || getIsPendingComposition(event, type)) {
                                    return;
                                }
                                const targetValue = event.target.value.normalize('NFKC');
                                if (targetValue.length > 1) {
                                    handleMultipleValues(targetValue, i);
                                    return;
                                }
                                const newValue = targetValue.length === 1 ? targetValue[0] : space;
                                const isNewValueValid = getIsValidValue(newValue, type);
                                if (!isNewValueValid && newValue !== space) {
                                    return;
                                }
                                const removedValidValue = isValidValue && newValue === space;
                                if (removedValidValue || isNewValueValid) {
                                    const newValues = [...values];
                                    newValues[i] = newValue;
                                    if (isNewValueValid) {
                                        focus(i + 1);
                                    }
                                    onValue(newValues.join(''));
                                }
                            }}
                            {...rest}
                        />
                    </Fragment>
                );
            })}
        </div>
    );
};

export const TotpInput = forwardRef(TotpInputBase);
