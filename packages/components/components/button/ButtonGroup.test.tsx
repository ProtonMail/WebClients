import { Fragment } from 'react';

import { render } from '@testing-library/react';

import { Button } from '@proton/atoms/Button/Button';

import { ButtonGroup } from './ButtonGroup';

describe('ButtonGroup', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('passes the group props to its buttons', () => {
        const { getByText } = render(
            <ButtonGroup>
                <Button>First</Button>
                <Button>Second</Button>
            </ButtonGroup>
        );

        expect(getByText('First').className).toContain('button-group-item');
    });

    it('does not pass props to a fragment child', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});

        render(
            <ButtonGroup>
                <Fragment>
                    <Button>First</Button>
                </Fragment>
                <Button>Second</Button>
            </ButtonGroup>
        );

        expect(error).not.toHaveBeenCalled();
    });
});
