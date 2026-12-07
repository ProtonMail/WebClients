/*
 * This file is auto-generated. Do not modify it manually!
 */
import { type SVGProps, forwardRef } from 'react';

import type { IconSize } from '../types';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'ref'> {
    /** If specified, renders an sr-only element for screenreaders */
    alt?: string;
    /** If specified, renders an inline title element */
    title?: string;
    /**
     * The size of the icon
     * Refer to the sizing taxonomy: https://design-system.protontech.ch/?path=/docs/components-icon--basic#sizing
     */
    size?: IconSize;
}

export const IcMeetWhiteboard = forwardRef<SVGSVGElement, IconProps>(function IcMeetWhiteboard(
    { alt, title, size = 4, className = '', viewBox = '0 0 16 16', ...rest },
    ref
) {
    return (
        <>
            <svg
                ref={ref}
                viewBox={viewBox}
                className={`icon-size-${size} ${className}`}
                role="img"
                focusable="false"
                aria-hidden="true"
                {...rest}
            >
                {title ? <title>{title}</title> : null}

                <path
                    d="M3.6667 2H12.3333C13.6667 2 14.3333 2.6667 14.3333 4V12C14.3333 13.3333 13.6667 14 12.3333 14H3.6667C2.3333 14 1.6667 13.3333 1.6667 12V4C1.6667 2.6667 2.3333 2 3.6667 2Z"
                    stroke="currentColor"
                    fill="none"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
                <path
                    d="M4 10.3333C5.0667 6.3333 6.4 6.2 7.3333 8.6667C8.2 11 9.4667 10.9333 10.4 7.7333C10.8 6.4 11.4667 5.9333 12 6.4"
                    stroke="currentColor"
                    fill="none"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
            </svg>
            {alt ? <span className="sr-only">{alt}</span> : null}
        </>
    );
});
