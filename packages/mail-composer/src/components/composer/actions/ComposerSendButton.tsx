import type { ReactNode, Ref } from 'react';
import { forwardRef } from 'react';

import type { ButtonLikeShape } from '@proton/atoms/Button/ButtonLike';
import type { Color } from '@proton/atoms/ButtonGroup/ButtonGroup';
import { ButtonGroup } from '@proton/atoms/ButtonGroup/ButtonGroup';

interface Props {
    color: Color;
    shape: ButtonLikeShape;
    primaryAction: ReactNode;
    secondaryAction?: ReactNode;
}

const ComposerSendButton = ({ primaryAction, secondaryAction, color, shape }: Props, ref: Ref<HTMLDivElement>) => {
    return (
        <ButtonGroup ref={ref} color={color} shape={shape} data-testid="composer:send-actions">
            {primaryAction}
            {secondaryAction}
        </ButtonGroup>
    );
};

export default forwardRef(ComposerSendButton);
