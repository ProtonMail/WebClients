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

export const IcMeetPhone = forwardRef<SVGSVGElement, IconProps>(function IcMeetPhone(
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
                    d="M10.0831 9.3767L8.735 10.7065C8.032 10.2826 7.3789 9.781 6.7881 9.2111C6.2191 8.6193 5.7175 7.9661 5.2927 7.2636L6.6212 5.9155C6.7017 5.8338 6.7561 5.73 6.7774 5.6173C6.7987 5.5047 6.786 5.3882 6.7409 5.2827L5.3557 2.0539C5.3009 1.9266 5.2023 1.8232 5.0777 1.7625C4.9531 1.7018 4.8109 1.6879 4.6769 1.7234L2.1369 2.3952C2.0101 2.4281 1.8981 2.503 1.8194 2.6078C1.7408 2.7126 1.7 2.841 1.7037 2.9719C1.8653 5.9261 3.0936 8.7212 5.1605 10.8381C7.2778 12.9056 10.0736 14.1342 13.0285 14.2955C13.1596 14.2999 13.2883 14.2594 13.3933 14.1808C13.4983 14.1021 13.5733 13.99 13.6059 13.863L14.2771 11.3217C14.3127 11.1878 14.2989 11.0455 14.2384 10.921C14.1778 10.7963 14.0744 10.6977 13.9472 10.6429L10.7177 9.2583C10.6122 9.2126 10.4954 9.1994 10.3823 9.2205C10.2692 9.2416 10.165 9.296 10.0831 9.3767Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                ></path>
            </svg>
            {alt ? <span className="sr-only">{alt}</span> : null}
        </>
    );
});
