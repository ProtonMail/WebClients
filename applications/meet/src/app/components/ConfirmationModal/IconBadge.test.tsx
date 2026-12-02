import { render } from '@testing-library/react';

import { IcMeetCheck } from '@proton/icons/icons/IcMeetCheck';

import { IconBadge } from './IconBadge';

describe('IconBadge', () => {
    it('renders the icon inside a badge hidden from assistive technology', () => {
        const { container } = render(<IconBadge color="green" Icon={IcMeetCheck} />);
        const badge = container.firstElementChild;

        expect(badge).toHaveAttribute('aria-hidden', 'true');
        expect(badge?.querySelector('svg')).toBeInTheDocument();
    });
});
