import type { ReactNode } from 'react';

import { c } from 'ttag';

import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import type { IconName } from '../../components/LumoIcon/LumoIcon';
import { LumoIcon } from '../../components/LumoIcon/LumoIcon';

/*
 * Right-hand pictures of the Lumo Code tour (Figma 8KuLocdpyvZaokN1GEep1P, 3981:41345). Pictures
 * only: nothing in them can be clicked or focused, and screen readers skip them (aria-hidden).
 * Built in code so the words a reader would recognise go through translation. The terminal's own
 * output and the Python sample stay in English, as Lumo Code and the API print them.
 */

const LUMO_CODE_NAME = `${LUMO_SHORT_APP_NAME} Code`;

/*
 * The 8-bit Lumo cat from the Lumo Code start screen (Figma 9OrlEQsLBJZmt9LjOk9olP, 8282:10754),
 * one character per pixel: . empty · o outline · p purple · s shade · w white · y gold · l light gold.
 */
const CAT_PIXELS = [
    '..oo.............oo.....',
    '.oppo...........oppo....',
    '.opppo.........opppo....',
    '.opsppo.......oppspo....',
    '.opssppoooooooppsspo....',
    '.opppppppppppppppppo....',
    '.oppwwwwpppppwwwwppo....',
    'oppwoowwwpppwoowwwppo...',
    'oppwoowwwpppwoowwwppo...',
    'oppwoowwwpppwoowwwppo...',
    'opppwwwwpppppwwwwpppo...',
    'opppppppppopppppppppo...',
    'opppppppppppppppppppo...',
    '.ospppppppppppppppso....',
    '..oopppppppppppppoo.....',
    '....ooooooooooooo.......',
    '.....opppylypppo........',
    '.....oppplolpppo........',
    '....oppppylyppppo.......',
    '....opppppppppppo...oo..',
    '....opppppppppppo..oppo.',
    '...opppppppppppppo.oppo.',
    '...opppppppppppppo.oppo.',
    '...opppppppppppppo..oppo',
    '..osspppppppppppssoooppo',
    '..ossopppopopppossoppppo',
    '..ossopppopopppossopppo.',
    '..ossopppopopppossooooo.',
    '..ossopppopoppposso.....',
    '...ooospsosospsoooo.....',
    '.....ooooo.ooooo........',
];

const CAT_COLORS: Record<string, string> = {
    o: '#1b1340',
    p: '#6d4bff',
    s: '#4a2dc5',
    w: '#fdfdfd',
    y: '#eeb63f',
    l: '#fbdb6a',
};

/** In Figma each pixel is 5.583px on the 1211px-wide terminal. */
const CAT_PIXEL_SIZE = 5.583;

const PixelCat = () => {
    const width = CAT_PIXELS[0].length;
    const height = CAT_PIXELS.length;
    return (
        <svg
            width={width * CAT_PIXEL_SIZE}
            height={height * CAT_PIXEL_SIZE}
            viewBox={`0 0 ${width} ${height}`}
            shapeRendering="crispEdges"
            className="block"
        >
            {CAT_PIXELS.flatMap((row, y) => {
                return Array.from(row).map((pixel, x) => {
                    const fill = CAT_COLORS[pixel];
                    if (!fill) {
                        return null;
                    }
                    return <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} />;
                });
            })}
        </svg>
    );
};

interface TerminalLineProps {
    label: string;
    children: ReactNode;
}

/** One "[Label]   value" line of the start screen; labels are padded to 12 columns like the CLI. */
const TerminalLine = ({ label, children }: TerminalLineProps) => {
    return (
        <p className="m-0 code-onboarding-terminal-line">
            {`[${label}]`.padEnd(12, ' ')}
            {children}
        </p>
    );
};

/**
 * Step 1: the Lumo Code start screen in a terminal window. Laid out at the Figma source size
 * (1211px wide) and scaled down as a whole, so it keeps the proportions of the design.
 */
export const LumoCodeTerminalIllustration = () => {
    // translator: What someone types into Lumo Code, shown in a small picture of a terminal. Keep it short.
    const prompt = c('collider_2025: Illustration').t`build a live dashboard`;
    return (
        <div className="code-onboarding-terminal-frame relative shrink-0" aria-hidden="true">
            <div className="code-onboarding-terminal absolute top-0 left-0 flex flex-column flex-nowrap overflow-hidden lumo-font-mono">
                <div className="code-onboarding-terminal-titlebar flex flex-nowrap items-center shrink-0">
                    <span className="code-onboarding-terminal-light code-onboarding-terminal-light--red radius-full shrink-0" />
                    <span className="code-onboarding-terminal-light code-onboarding-terminal-light--yellow radius-full shrink-0" />
                    <span className="code-onboarding-terminal-light code-onboarding-terminal-light--green radius-full shrink-0" />
                    <span className="code-onboarding-terminal-title flex-1 text-center">
                        shop — ✦ {LUMO_SHORT_APP_NAME} · shop — lumo — 142×46
                    </span>
                </div>
                <div className="code-onboarding-terminal-body flex flex-column flex-nowrap flex-1">
                    <div className="flex flex-column flex-nowrap items-center justify-center flex-1">
                        <div className="code-onboarding-terminal-info flex flex-column flex-nowrap">
                            <div className="code-onboarding-terminal-cat flex justify-center">
                                <PixelCat />
                            </div>
                            <TerminalLine label="Version">
                                <span className="code-onboarding-terminal--brand code-onboarding-terminal--bold">
                                    {LUMO_CODE_NAME}
                                </span>{' '}
                                0.2.10
                            </TerminalLine>
                            <TerminalLine label="Account">
                                <span className="code-onboarding-terminal--strong">you@proton.me</span>
                                {' · '}
                                <span className="code-onboarding-terminal--brand">
                                    {LUMO_SHORT_APP_NAME} Plus (organisation seat)
                                </span>
                            </TerminalLine>
                            <TerminalLine label="Model">
                                <span className="code-onboarding-terminal--strong">lumo-max</span>
                                {' · lumo · '}
                                <span className="code-onboarding-terminal--green">
                                    U2L-encrypted to {LUMO_SHORT_APP_NAME}
                                </span>
                            </TerminalLine>
                            <TerminalLine label="Privacy">off · /privacy on to mask personal data</TerminalLine>
                            <TerminalLine label="Project">
                                <span className="code-onboarding-terminal--strong code-onboarding-terminal--bold">
                                    ~/shop
                                </span>
                            </TerminalLine>
                            <TerminalLine label="Session">
                                <span className="code-onboarding-terminal--strong">a655722c</span>
                                {' · signed with '}
                                <span className="code-onboarding-terminal--strong">04c01a72</span>
                            </TerminalLine>
                            <TerminalLine label="Context">
                                <span className="code-onboarding-terminal--strong">1 skill · 1 plugin</span>
                            </TerminalLine>
                            <TerminalLine label="Keys">
                                /help · @ files · ctrl+v image · shift+tab mode · ctrl+c exit
                            </TerminalLine>
                        </div>
                    </div>
                    <div className="code-onboarding-terminal-rule shrink-0" />
                    <p className="code-onboarding-terminal-line code-onboarding-terminal-prompt m-0 flex flex-nowrap items-center shrink-0">
                        <span className="code-onboarding-terminal--brand code-onboarding-terminal--bold">›&nbsp;</span>
                        <span className="code-onboarding-terminal--strong text-ellipsis">{prompt}</span>
                        <span className="code-onboarding-terminal-cursor shrink-0" />
                    </p>
                    <div className="code-onboarding-terminal-rule shrink-0" />
                    <div className="code-onboarding-terminal-line code-onboarding-terminal-status flex flex-nowrap justify-space-between shrink-0">
                        <span>
                            <span className="code-onboarding-terminal--brand">lumo-max</span> · ask · 🔒 U2L · ⊞ 1
                        </span>
                        <span>shift+tab mode · /help</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

const LANGUAGE_TABS = ['cURL', 'Python', 'TypeScript', 'Rust'];
const ACTIVE_TAB = 'Python';

/** Step 2: the API docs code block (Figma "Web/API/Code block"), Python selected. */
export const ApiCodeIllustration = () => {
    // translator: The question sent to the API in a code sample, inside a small picture. Keep the full stop.
    const question = c('collider_2025: Illustration').t`Explain quantum entanglement.`;
    const code = [
        'import os',
        'from openai import OpenAI',
        '',
        'client = OpenAI(',
        '    base_url="https://lumo-api.proton.me/v1",',
        '    api_key=os.environ["LUMO_API_KEY"],',
        ')',
        'reply = client.chat.completions.create(',
        '    model="lumo-lite",',
        `    messages=[{"role": "user", "content": "${question}"}],`,
        ')',
    ].join('\n');

    return (
        <div className="code-onboarding-api-frame relative shrink-0" aria-hidden="true">
            <div className="code-onboarding-api absolute top-0 left-0 flex flex-column flex-nowrap gap-2">
                <div className="flex flex-nowrap items-center gap-1">
                    {LANGUAGE_TABS.map((tab) => {
                        const isActive = tab === ACTIVE_TAB;
                        return (
                            <span
                                key={tab}
                                className={clsx(
                                    'code-onboarding-api-tab radius-8 shrink-0',
                                    isActive
                                        ? 'lumo-bg-control-fill lumo-label-medium lumo-color-glyph'
                                        : 'lumo-body-small lumo-color-glyph-mid'
                                )}
                            >
                                {tab}
                            </span>
                        );
                    })}
                    <span className="flex-1" />
                    <span className="code-onboarding-api-copy inline-flex flex-nowrap items-center gap-2 px-3 shrink-0 lumo-label-medium lumo-color-glyph">
                        <LumoIcon name="Copy" size={16} strokeWidth={1.4} />
                        {c('Action').t`Copy`}
                    </span>
                </div>
                <pre className="code-onboarding-api-code m-0 px-4 radius-12 lumo-font-mono lumo-color-glyph-inverse lumo-bg-panel-inverse">
                    {code}
                </pre>
            </div>
        </div>
    );
};

interface UltraFeature {
    icon: IconName;
    label: string;
}

const getUltraFeatures = (): UltraFeature[] => {
    return [
        { icon: 'Sparkles', label: c('collider_2025: Info').t`More Max model usage` },
        { icon: 'Image', label: c('collider_2025: Info').t`More image generations` },
        { icon: 'Folder', label: c('collider_2025: Info').t`More room for skills and projects` },
        { icon: 'CodeXml', label: LUMO_CODE_NAME },
        { icon: 'KeyRound', label: c('collider_2025: Info').t`API access` },
    ];
};

/** Step 3: what Lumo Ultra adds (Figma "Lumo Ultra feature summary"). */
export const UltraPlanIllustration = () => {
    return (
        <div
            className="flex flex-column flex-nowrap gap-3 p-5 border lumo-border radius-16 lumo-bg-panel-elevated w-custom"
            style={{ '--w-custom': '20rem' }}
            aria-hidden="true"
        >
            <span className="lumo-title-large lumo-color-glyph">{PLAN_NAMES[PLANS.LUMO_ULTRA]}</span>
            <ul className="unstyled m-0 flex flex-column flex-nowrap code-onboarding-ultra-features lumo-color-glyph">
                {getUltraFeatures().map((feature) => {
                    return (
                        <li key={feature.icon} className="flex flex-nowrap items-center code-onboarding-ultra-feature">
                            <LumoIcon name={feature.icon} size={18} strokeWidth={1.4} className="shrink-0" />
                            <span className="flex-1 lumo-body-medium lumo-color-glyph">{feature.label}</span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};
