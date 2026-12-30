import { render, screen } from '@testing-library/react';

import { IcCalendarDay } from '@proton/icons/icons/IcCalendarDay';

import { IconRow } from './IconRow';

describe('IconRow', () => {
    it('uses the title as the field label while keeping the icon inside the tooltip trigger', () => {
        const { container } = render(
            <IconRow id="event-title" title="Event title" icon={<IcCalendarDay />}>
                <input id="event-title" />
            </IconRow>
        );

        expect(screen.getByRole('textbox', { name: 'Event title' })).toBeInTheDocument();
        expect(screen.getByText('Event title')).toHaveClass('sr-only');
        expect(container.querySelector('label > span > svg')).toBeInTheDocument();
    });
});
