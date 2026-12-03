import { IcPenSquare } from '@proton/icons/icons/IcPenSquare';

import { CircleButton } from '../../atoms/CircleButton/CircleButton';
import { useWhiteboardControl } from '../../hooks/whiteboard/useWhiteboardControl';

export const WhiteboardButton = () => {
    const { isAvailable, label, isShown, onSelect, prefetch } = useWhiteboardControl();

    if (!isAvailable) {
        return null;
    }

    return (
        <CircleButton
            IconComponent={IcPenSquare}
            onClick={onSelect}
            onPointerEnter={prefetch}
            onFocus={prefetch}
            variant={isShown ? 'active' : 'default'}
            ariaLabel={label}
            tooltipTitle={label}
        />
    );
};
