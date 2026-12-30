import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CheckListItem } from './CheckListItem';

const checklistItemProps = {
    icon: 'icon',
    text: 'text',
    done: false,
};

describe('ChecklistItem', () => {
    it('Should trigger onclick when clicked', async () => {
        const onClick = vi.fn();
        render(<CheckListItem {...checklistItemProps} onClick={onClick} />);
        await userEvent.click(screen.getByRole('button'));
        expect(onClick).toHaveBeenCalled();
    });

    it('Should not trigger onclick when disabled', async () => {
        const onClick = vi.fn();
        render(<CheckListItem {...checklistItemProps} onClick={onClick} disabled />);
        await userEvent.click(screen.getByRole('button'));
        expect(onClick).not.toHaveBeenCalled();
    });

    it('Should trigger onclick when done', async () => {
        const onClick = vi.fn();
        render(<CheckListItem {...checklistItemProps} onClick={onClick} done />);
        await userEvent.click(screen.getByRole('button'));
        expect(onClick).toHaveBeenCalled();
    });
});
