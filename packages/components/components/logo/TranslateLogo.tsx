import { useState } from 'react';

import { TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';
import generateUID from '@proton/utils/generateUID';

import LogoBase, { type LogoProps } from './LogoBase';

/**
 * The designer's lockup: the mark is as high as the drawing and wider than the square the other apps' marks sit
 * in. "Translate" follows it alone in the short lockup, and after "Proton" in the full one.
 */
export const TRANSLATE_LOGO_HEIGHT = 36;
export const TRANSLATE_LOGO_WIDTHS = { mark: 49.085, short: 173.009, full: 257.246 };
/** Where the wordmark starts, and how far "Translate" moves to leave room for "Proton". */
const WORDMARK_START = 60.266;
const PROTON_WIDTH = 84.237;

// Cropped to the drawing, scaled to its width and minified with SVGO at three decimals. The same "Translate"
// serves both lockups. The right shape is whole and drawn first, under the left one, where the designer's file
// cuts the left one out of it.
const LEFT =
    'M29.119 30.065H1.907q-2.798 0-1.491-2.236L5.82 17.205q1.117-2.052 0-4.1L.416 2.48Q-.89.057 1.906.057H29.12q5.405 0 5.405 5.405V24.66q0 5.405-5.405 5.405';
const RIGHT =
    'M19.966 5.935h27.212q2.797 0 1.492 2.236l-5.405 10.624q-1.117 2.052 0 4.1L48.67 33.52q1.305 2.423-1.492 2.423H19.966q-5.405 0-5.405-5.405V11.34q0-5.405 5.405-5.405';
// Where the two shapes overlap: a shade over the left shape that fades towards its top left corner.
const OVERLAP = 'M34.524 24.66q0 5.405-5.405 5.405H14.56V11.34q0-5.405 5.405-5.405h14.558z';
const LETTER =
    'm22.958 10.653 1.787.53q-1.114 3.193-2.866 5.538a16.7 16.7 0 0 1-4.192 3.934q-2.44 1.605-5.642 2.628a3.4 3.4 0 0 0-.283-.512q-.178-.3-.39-.616-.21-.302-.389-.494 3.114-.865 5.448-2.311a14.4 14.4 0 0 0 3.945-3.581q1.627-2.153 2.582-5.116m-7.518.106q.937 2.751 2.566 4.92a15.1 15.1 0 0 0 4.015 3.688q2.388 1.5 5.553 2.24-.192.194-.442.494-.229.302-.441.6-.195.318-.337.564-3.29-.863-5.695-2.504a16.3 16.3 0 0 1-4.087-4.04q-1.679-2.38-2.794-5.451zm-4.191-.97h16.078v1.622H11.25zm7.128-2.912h1.716v3.9h-1.716z';
const PROTON =
    'M60.266 22.516v5.09h3.637v-4.868c0-.473.19-.93.533-1.263a1.84 1.84 0 0 1 1.285-.524h3.73a6.6 6.6 0 0 0 4.635-1.89 6.4 6.4 0 0 0 1.919-4.554 6.4 6.4 0 0 0-1.92-4.558 6.6 6.6 0 0 0-4.638-1.887h-9.181v6.362h3.637v-2.998h5.301a3.13 3.13 0 0 1 2.195.893 3.02 3.02 0 0 1 .909 2.155 3.02 3.02 0 0 1-.91 2.156 3.13 3.13 0 0 1-2.193.893h-3.852c-.667 0-1.33.126-1.943.381a5.06 5.06 0 0 0-2.752 2.705c-.26.6-.392 1.25-.392 1.907m49.476-5.268h-3.903v4.9c0 1.708.626 2.49 2.42 2.49.17 0 .598 0 1.14-.029v2.882c-.74.195-1.395.31-2.11.31-3.018 0-5.07-1.791-5.07-5.177v-5.376h-2.426V14.42h.607a1.83 1.83 0 0 0 1.68-1.104c.093-.218.137-.449.137-.683V9.97h3.616v4.451h3.903v2.828zm-27.687-3.021a7.5 7.5 0 0 1 1.797.194v3.178l-.97-.028c-1.997 0-2.853.891-2.853 2.703v7.33h-3.622v-7.72c0-3.15 1.882-5.657 5.647-5.657zm2.88 6.829c0-3.875 2.995-6.83 7.159-6.83s7.159 2.955 7.159 6.83-2.996 6.857-7.16 6.857-7.159-2.982-7.159-6.857m10.75 0c0-2.202-1.51-3.762-3.593-3.762-2.082 0-3.593 1.56-3.593 3.762s1.511 3.762 3.593 3.762 3.593-1.533 3.593-3.762m15.144 0c0-3.875 2.996-6.83 7.16-6.83s7.159 2.955 7.159 6.83-2.995 6.857-7.16 6.857c-4.163 0-7.159-2.982-7.159-6.857m10.752 0c0-2.202-1.51-3.762-3.592-3.762s-3.594 1.56-3.594 3.762 1.512 3.762 3.594 3.762 3.592-1.533 3.592-3.762m11.72-6.83c3.994 0 6.247 2.482 6.247 5.937v7.442h-3.594v-7.163c0-1.923-.884-3.122-2.652-3.122s-2.652 1.199-2.652 3.122v7.163h-3.623v-7.442c0-3.457 2.254-5.936 6.275-5.936';
const TRANSLATE =
    'M66.305 27.623v-16.08h-6.039V8.074h15.77v3.469h-6.04v16.08zm8.51-7.94c0-3.239 1.889-5.819 5.666-5.819.687 0 1.202.058 1.803.201v3.268l-.973-.029c-2.004 0-2.862.917-2.862 2.78v7.539h-3.635zm14.848 8.255c-3.52 0-6.44-2.809-6.44-7.051 0-4.013 3.034-7.023 7.127-7.023 4.063 0 7.097 2.695 7.097 7.052v6.707h-3.205l-.229-2.007c-.86 1.462-2.405 2.322-4.35 2.322m.687-3.182c1.745 0 3.52-1.232 3.52-3.87 0-2.35-1.546-3.869-3.52-3.869-2.004 0-3.55 1.577-3.55 3.87s1.517 3.87 3.55 3.87m9.34-4.786c0-3.555 2.26-6.106 6.296-6.106 4.007 0 6.267 2.551 6.267 6.106v7.653h-3.606v-7.367c0-1.977-.887-3.21-2.66-3.21-1.776 0-2.663 1.233-2.663 3.21v7.367H99.69zm20.144 7.968c-3.12 0-5.352-1.806-5.552-4.357h3.462c.172 1.032 1.088 1.52 2.09 1.52 1.03 0 1.66-.488 1.66-1.147 0-2.178-6.87-.831-6.87-6.048 0-2.236 1.862-4.042 4.895-4.042 2.947-.028 4.95 1.548 5.15 4.185h-3.404c-.143-.802-.773-1.347-1.746-1.347-.945 0-1.545.516-1.545 1.204 0 2.092 6.954.888 6.954 6.048 0 2.407-2.346 3.984-5.094 3.984m7.539-.315V8.074h3.605v19.549zm12.375.315c-3.52 0-6.44-2.809-6.44-7.051 0-4.013 3.034-7.023 7.126-7.023 4.065 0 7.098 2.695 7.098 7.052v6.707h-3.205l-.23-2.007c-.858 1.462-2.403 2.322-4.349 2.322m.686-3.182c1.747 0 3.52-1.232 3.52-3.87 0-2.35-1.545-3.869-3.52-3.869-2.002 0-3.548 1.577-3.548 3.87s1.517 3.87 3.548 3.87m15.522 3.067c-3.033 0-5.094-1.805-5.094-5.274v-5.503h-2.433V14.15h2.433V9.594h3.635v4.557h3.92v2.895h-3.92v5.016c0 1.749.63 2.551 2.432 2.551l1.145-.029v2.953c-.744.2-1.402.286-2.118.286m10.384.115c-4.178 0-6.983-2.981-6.983-7.051 0-4.042 2.863-7.023 6.898-7.023 3.92 0 6.754 3.01 6.754 7.023 0 .516 0 .716-.057 1.232h-10.16c.429 1.835 1.717 2.81 3.463 2.81 1.573 0 2.46-.43 3.005-1.376h3.347c-.83 2.98-3.547 4.385-6.267 4.385m-3.577-8.34h6.84c-.23-1.578-1.603-2.724-3.348-2.724-1.803 0-3.091 1.09-3.492 2.723';

interface DrawingProps {
    /** Gradients are found by id, which has to differ between the logos on a page. */
    uid: string;
    mark?: boolean;
    wordmark?: 'short' | 'full';
}

/** The lockup at its own size, to place in an svg. One colour for both words, as the designer drew them. */
export const TranslateLogoDrawing = ({ uid, mark = true, wordmark }: DrawingProps) => (
    <>
        {mark && (
            <>
                <path fill={`url(#${uid}-a)`} d={RIGHT} />
                <path fill={`url(#${uid}-b)`} d={LEFT} />
                <path fill={`url(#${uid}-c)`} d={OVERLAP} />
                <path fill="#fff" d={LETTER} />
                <defs>
                    <linearGradient
                        id={`${uid}-a`}
                        x1="12.835"
                        x2="38.794"
                        y1="14.62"
                        y2="29.824"
                        gradientUnits="userSpaceOnUse"
                    >
                        <stop stopColor="#0e669d" />
                        <stop offset="1" stopColor="#46e2da" />
                    </linearGradient>
                    <linearGradient
                        id={`${uid}-b`}
                        x1=".568"
                        x2="38.506"
                        y1="1.717"
                        y2="30.074"
                        gradientUnits="userSpaceOnUse"
                    >
                        <stop stopColor="#47e2da" />
                        <stop offset="1" stopColor="#6044e7" />
                    </linearGradient>
                    <linearGradient
                        id={`${uid}-c`}
                        x1="31.268"
                        x2="15.782"
                        y1="36.841"
                        y2="6.538"
                        gradientUnits="userSpaceOnUse"
                    >
                        <stop stopColor="#035f99" />
                        <stop offset="1" stopColor="#225585" stopOpacity="0" />
                    </linearGradient>
                </defs>
            </>
        )}
        {wordmark && (
            <g fill="var(--logo-text-proton-color)">
                {wordmark === 'full' && <path d={PROTON} />}
                <path d={TRANSLATE} transform={wordmark === 'full' ? `translate(${PROTON_WIDTH})` : undefined} />
            </g>
        )}
    </>
);

// In the 36 by 36 box of the other logos: the mark alone spans the same 28 units as their marks, and the lockup
// is scaled to bring its capitals to the height and baseline of their wordmarks.
const GLYPH_SCALE = 28 / TRANSLATE_LOGO_WIDTHS.mark;
const GLYPH_TRANSFORM = `translate(4 ${(36 - TRANSLATE_LOGO_HEIGHT * GLYPH_SCALE) / 2}) scale(${GLYPH_SCALE})`;
const LOCKUP_SCALE = 0.72;
const LOCKUP_TOP = 5.1;

const TranslateLogo = ({ variant = 'with-wordmark', hasTitle = true, ...rest }: LogoProps) => {
    const [uid] = useState(generateUID('logo'));

    let logoWidth: number;
    let transform: string;

    switch (variant) {
        case 'glyph-only':
            logoWidth = 36;
            transform = GLYPH_TRANSFORM;
            break;
        case 'wordmark-only':
            logoWidth = Math.ceil((TRANSLATE_LOGO_WIDTHS.full - WORDMARK_START) * LOCKUP_SCALE);
            transform = `translate(${-WORDMARK_START * LOCKUP_SCALE} ${LOCKUP_TOP}) scale(${LOCKUP_SCALE})`;
            break;
        default:
            logoWidth = Math.ceil(TRANSLATE_LOGO_WIDTHS.full * LOCKUP_SCALE);
            transform = `translate(0 ${LOCKUP_TOP}) scale(${LOCKUP_SCALE})`;
            break;
    }

    return (
        <LogoBase
            uid={uid}
            logoWidth={logoWidth}
            logoHeight={36}
            title={hasTitle ? TRANSLATE_APP_NAME : undefined}
            variant={variant}
            {...rest}
        >
            <g transform={transform}>
                <TranslateLogoDrawing
                    uid={uid}
                    mark={variant !== 'wordmark-only'}
                    wordmark={variant === 'glyph-only' ? undefined : 'full'}
                />
            </g>
        </LogoBase>
    );
};

export default TranslateLogo;
