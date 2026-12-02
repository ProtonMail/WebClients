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

export const IcMeetStopAlt = forwardRef<SVGSVGElement, IconProps>(function IcMeetStopAlt(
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
                    d="M14.9973 8C14.9973 11.8645 11.8645 14.9973 8 14.9973C4.1355 14.9973 1.0027 11.8645 1.0027 8C1.0027 4.1355 4.1355 1.0027 8 1.0027C11.8645 1.0027 14.9973 4.1355 14.9973 8Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
                <path
                    d="M5.6677 5.6676H10.3325V10.3324H5.6677V5.6676Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
            </svg>
            {alt ? <span className="sr-only">{alt}</span> : null}
        </>
    );
});
