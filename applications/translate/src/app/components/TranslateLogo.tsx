import { useId } from 'react';

import {
    TRANSLATE_LOGO_HEIGHT,
    TRANSLATE_LOGO_WIDTHS,
    TranslateLogoDrawing,
} from '@proton/components/components/logo/TranslateLogo';
import { TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';

type Variant = keyof typeof TRANSLATE_LOGO_WIDTHS;

interface Props {
    variant?: Variant;
    /** Height in pixels. The width follows. */
    height?: number;
    className?: string;
}

/**
 * The Proton Translate logo for the header: the designer's lockup at its own proportions, where the shared
 * logo fits it to the box of the other apps' logos. The wordmark takes the text colour of the theme.
 */
export const TranslateLogo = ({ variant = 'full', height = 25, className }: Props) => {
    const uid = useId();
    const width = TRANSLATE_LOGO_WIDTHS[variant];

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${width} ${TRANSLATE_LOGO_HEIGHT}`}
            width={(width / TRANSLATE_LOGO_HEIGHT) * height}
            height={height}
            fill="none"
            role="img"
            aria-label={TRANSLATE_APP_NAME}
            className={className}
        >
            <TranslateLogoDrawing uid={uid} wordmark={variant === 'mark' ? undefined : variant} />
        </svg>
    );
};
