import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import { IconX } from './icons';

interface Props {
    size: 'small' | 'medium';
    onClick: () => void;
}

/** Removes the only document, which has no list to remove it from. */
export const RemoveDocumentButton = ({ size, onClick }: Props) => {
    const label = c('Action').t`Remove`;

    return (
        <Button icon shape="ghost" size={size} className="translate-flush-end" onClick={onClick} title={label}>
            <IconX alt={label} />
        </Button>
    );
};
