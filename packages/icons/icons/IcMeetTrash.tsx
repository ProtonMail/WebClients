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

export const IcMeetTrash = forwardRef<SVGSVGElement, IconProps>(function IcMeetTrash(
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
                    d="M2.6667 4.3333H13.3333"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
                <path
                    d="M6 4.3333V3C6 2.6 6.2667 2.3333 6.6667 2.3333H9.3333C9.7333 2.3333 10 2.6 10 3V4.3333"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
                <path
                    d="M4 4.3333L4.6667 12.6667C4.7333 13.2667 5.1333 13.6667 5.6667 13.6667H10.3333C10.8667 13.6667 11.2667 13.2667 11.3333 12.6667L12 4.3333"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
                <path
                    d="M6.6667 7V11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
                <path
                    d="M9.3333 7V11"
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
