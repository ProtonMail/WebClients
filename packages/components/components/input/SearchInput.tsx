import type { ChangeEvent } from 'react';
import { forwardRef, useEffect, useRef, useState } from 'react';

import { Input, type InputProps } from '@proton/atoms/Input/Input';
import useDebounceInput from '@proton/hooks/useDebounceInput';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import noop from '@proton/utils/noop';

/**
 * <SearchInput delay={500} onChange={handleChange} value={keywords} />
 * @param delay used to debounce search value (default: 0)
 * @param onChange returns directly the value and not the event
 * @param value initial
 */
interface Props extends Omit<InputProps, 'onChange'> {
    delay?: number;
    onChange?: (value: string) => void;
    value?: string;
}

const SearchInput = forwardRef<HTMLInputElement, Props>(
    ({ delay = 200, onChange = noop, value = '', type = 'search', ...rest }, ref) => {
        const [keywords, setKeywords] = useState(value);
        const words = useDebounceInput(keywords, delay);

        const handleChange = ({ target }: ChangeEvent<HTMLInputElement>) => setKeywords(target.value);

        const lastEmitted = useRef<string | undefined>(undefined);

        useEffect(() => {
            lastEmitted.current = words;
            onChange(words);
        }, [words]);

        useEffect(() => {
            // The parent echoing back what we just emitted must not overwrite what is being typed meanwhile
            if (value === lastEmitted.current) {
                return;
            }
            setKeywords(value);
        }, [value]);

        return (
            <Input
                ref={ref}
                value={keywords}
                onChange={handleChange}
                type={type}
                prefix={type === 'search' ? <IcMagnifier /> : undefined}
                {...rest}
            />
        );
    }
);

SearchInput.displayName = 'SearchInput';
export default SearchInput;
