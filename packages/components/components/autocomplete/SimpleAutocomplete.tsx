import type { Props as AutocompleteProps } from '@proton/atoms/Autocomplete/Autocomplete';
import { Autocomplete } from '@proton/atoms/Autocomplete/Autocomplete';

interface Props extends Omit<AutocompleteProps<string>, 'getData' | 'onSelect'> {}

const id = <T,>(x: T) => x;

const SimpleAutocomplete = ({ value = '', ...rest }: Props) => {
    return <Autocomplete {...rest} value={value} onSelect={rest.onChange} getData={id} />;
};

export default SimpleAutocomplete;
