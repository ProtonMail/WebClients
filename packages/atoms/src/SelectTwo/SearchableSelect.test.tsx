// @vitest-environment jsdom

import { render } from '@testing-library/react';

import { InputField } from '../InputField/InputField';
import { Option } from '../Option/Option';
import { SearchableSelect } from './SearchableSelect';

describe('SearchableSelect accessible name', () => {
    const options = [<Option title="one" value="one" key="one" />, <Option title="two" value="two" key="two" />];

    it('uses the selected value as the name when unlabelled', () => {
        const { getByTestId } = render(
            <SearchableSelect value="two" data-testid="dropdown-button">
                {options}
            </SearchableSelect>
        );

        expect(getByTestId('dropdown-button')).toHaveAccessibleName('two');
    });

    it('is named by its field label followed by its selected value', () => {
        const { getByRole } = render(
            <InputField as={SearchableSelect} label="Country" value="two" assistiveText="Pick one">
                {options}
            </InputField>
        );

        expect(getByRole('button', { name: 'Country two' })).toHaveAccessibleDescription('Pick one');
    });
});
