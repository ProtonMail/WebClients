import { useCallback, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Href } from '@proton/atoms/Href/Href';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import lumoCat8Bit from '@proton/styles/assets/img/lumo/lumo-cat-8bit.svg';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { ApiBaseUrlBar } from './ApiBaseUrlBar';
import { ApiDocsSectionHeader } from './ApiDocsElements';
import { LUMO_CODE_INSTALL_COMMAND, LUMO_CODE_WEBSITE_URL } from './lumoApiDocs.config';

import './ApiDocsLumoCodeSection.scss';

const LUMO_CODE_NAME = `${LUMO_SHORT_APP_NAME} Code`;
const LUMO_CODE_COMMAND = 'lumo';

const SESSION_PROMPT = 'fix the failing test';

const SESSION_STEPS = [
    { tool: 'Read', target: 'src/lib.rs', detail: '3 lines' },
    { tool: 'Edit', target: 'src/lib.rs', detail: '+1 −1' },
    { tool: 'Bash', target: 'cargo test', detail: 'exit 0 · 1.4s' },
];

const TYPING_DELAY_MS = 45;
const STEP_DELAY_MS = 700;

/** Typed prompt characters, then one frame per step, then one for the reply. */
const LAST_FRAME = SESSION_PROMPT.length + SESSION_STEPS.length + 1;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Plays the scripted session once the terminal scrolls into view; shows it whole when motion is reduced. */
const useSessionReplay = () => {
    const ref = useRef<HTMLDivElement>(null);
    const [frame, setFrame] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [canAnimate] = useState(() => typeof IntersectionObserver !== 'undefined' && !prefersReducedMotion());

    useEffect(() => {
        const el = ref.current;
        if (!canAnimate) {
            setFrame(LAST_FRAME);
            return;
        }
        if (!el) {
            return;
        }
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsPlaying(true);
                    observer.disconnect();
                }
            },
            { threshold: 0.5 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [canAnimate]);

    useEffect(() => {
        if (!isPlaying || frame >= LAST_FRAME) {
            return;
        }
        const timeout = setTimeout(
            () => setFrame((value) => value + 1),
            frame < SESSION_PROMPT.length ? TYPING_DELAY_MS : STEP_DELAY_MS
        );
        return () => clearTimeout(timeout);
    }, [isPlaying, frame]);

    const replay = useCallback(() => {
        setFrame(0);
        setIsPlaying(true);
    }, []);

    return { ref, frame, canAnimate, replay };
};

const LumoCodeTerminal = () => {
    const { ref, frame, canAnimate, replay } = useSessionReplay();
    const typed = SESSION_PROMPT.slice(0, frame);
    const isTyping = frame < SESSION_PROMPT.length;
    const stepsShown = Math.max(0, frame - SESSION_PROMPT.length);
    const isDone = frame >= LAST_FRAME;

    return (
        <figure ref={ref} className="api-docs-lumo-code__window m-0 overflow-hidden radius-12">
            <div className="api-docs-lumo-code__titlebar flex flex-nowrap items-center gap-2 px-3">
                <span className="api-docs-lumo-code__dots flex flex-nowrap gap-1.5" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                </span>
                <figcaption className="flex-1 min-w-0 text-center text-ellipsis">~/my-project — lumo</figcaption>
                {canAnimate && (
                    <button
                        type="button"
                        className="api-docs-lumo-code__replay flex items-center gap-1 px-2 radius-4"
                        onClick={replay}
                        disabled={!isDone}
                    >
                        <LumoIcon name="RotateCcw" size={12} strokeWidth={1.6} aria-hidden />
                        {c('collider_2025: Action').t`Replay`}
                    </button>
                )}
            </div>

            <div className="api-docs-lumo-code__screen flex flex-column flex-nowrap gap-4 p-4">
                <div className="flex flex-nowrap items-center gap-4">
                    <img className="api-docs-lumo-code__cat shrink-0" src={lumoCat8Bit} alt="" width={48} height={60} />
                    <dl className="api-docs-lumo-code__info m-0 min-w-0">
                        <dt>[Version]</dt>
                        <dd>
                            <b className="api-docs-lumo-code__accent">{LUMO_CODE_NAME}</b>
                        </dd>
                        <dt>[Model]</dt>
                        <dd>
                            lumo-lite · <span className="api-docs-lumo-code__ok">U2L-encrypted to Lumo</span>
                        </dd>
                        <dt>[Project]</dt>
                        <dd>~/my-project · AGENTS.md</dd>
                    </dl>
                </div>

                <div className="api-docs-lumo-code__session" aria-hidden={!isDone}>
                    <p className="m-0">
                        <span className="api-docs-lumo-code__accent">▌</span> <b>{typed}</b>
                        {isTyping && <span className="api-docs-lumo-code__cursor" aria-hidden="true" />}
                    </p>
                    {stepsShown > 0 && <br />}
                    {SESSION_STEPS.slice(0, stepsShown).map((step, index) => {
                        const isRunning = !isDone && index === stepsShown - 1;
                        return (
                            <p key={step.tool} className="api-docs-lumo-code__step m-0">
                                <span className={isRunning ? 'api-docs-lumo-code__spinner' : 'api-docs-lumo-code__ok'}>
                                    {isRunning ? '◌' : '✓'}
                                </span>{' '}
                                <b>{step.tool}</b> <span className="api-docs-lumo-code__target">{step.target}</span>{' '}
                                <span className="api-docs-lumo-code__muted">{step.detail}</span>
                            </p>
                        );
                    })}
                    {isDone && (
                        <p className="api-docs-lumo-code__reply mt-3 mb-0">
                            Fixed: <span className="api-docs-lumo-code__icode">add</span> subtracted its arguments
                            instead of adding them. The test passes now.
                        </p>
                    )}
                </div>
            </div>

            <div className="api-docs-lumo-code__input flex flex-nowrap items-center gap-2 mx-4 py-2">
                <span className="api-docs-lumo-code__accent">›</span>
                <span className="api-docs-lumo-code__muted">ask Lumo to do something…</span>
                {isDone && <span className="api-docs-lumo-code__cursor" aria-hidden="true" />}
            </div>
            <div className="api-docs-lumo-code__status flex flex-nowrap justify-space-between gap-4 px-4 pb-3">
                <span className="text-ellipsis">
                    <span className="api-docs-lumo-code__accent">lumo-lite</span> · ask ·{' '}
                    <span className="api-docs-lumo-code__ok">U2L</span>
                    {isDone && <> · Δ 1 file · ctrl+r review</>}
                </span>
                <span className="api-docs-lumo-code__status-help shrink-0">shift+tab mode · /help</span>
            </div>
        </figure>
    );
};

const InstallStep = ({ step, title, body }: { step: number; title: string; body: string }) => (
    <div className="flex flex-column flex-nowrap gap-1">
        <div className="flex flex-nowrap items-center gap-2">
            <span className="api-docs-lumo-code__step-number flex shrink-0 items-center justify-center radius-full lumo-label-small lumo-color-glyph lumo-bg-control-fill-mid">
                {step}
            </span>
            <h4 className="m-0 lumo-title-small lumo-color-glyph">{title}</h4>
        </div>
        <p className="m-0 lumo-body-small lumo-color-glyph-mid">{body}</p>
    </div>
);

export const ApiDocsLumoCodeSection = () => (
    <section id="code" className="api-docs-page-section-anchor flex flex-column flex-nowrap gap-6">
        <ApiDocsSectionHeader
            title={c('collider_2025: Title').t`Built on the API`}
            description={c('collider_2025: Info')
                .t`Use the ${LUMO_SHORT_APP_NAME} API from your terminal with ${LUMO_CODE_NAME}, ${BRAND_NAME}'s coding agent.`}
        />
        <article className="flex flex-column flex-nowrap gap-4 p-6 border lumo-border radius-16 lumo-bg-panel-elevated">
            <header className="flex flex-nowrap items-center gap-3">
                <span className="api-docs-lumo-code__icon flex shrink-0 items-center justify-center radius-8 lumo-color-glyph lumo-bg-control-fill-mid">
                    <LumoIcon name="SquareTerminal" size={20} strokeWidth={1.4} aria-hidden />
                </span>
                <div className="flex flex-column flex-nowrap min-w-0">
                    <h3 className="m-0 lumo-title-medium lumo-color-glyph">{LUMO_CODE_NAME}</h3>
                    <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                        {c('collider_2025: Info')
                            .t`A coding agent for your terminal, by ${BRAND_NAME} ${LUMO_SHORT_APP_NAME}`}
                    </p>
                </div>
            </header>
            <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                {c('collider_2025: Info')
                    .t`${LUMO_CODE_NAME} reads your project, makes changes, runs commands and tests, and explains what it did. It asks before it acts, and your prompts are encrypted to ${LUMO_SHORT_APP_NAME}. Sign in with a plan that includes the ${LUMO_SHORT_APP_NAME} API.`}
            </p>

            <LumoCodeTerminal />

            <div className="api-docs-card-row api-docs-card-row--steps">
                <InstallStep
                    step={1}
                    title={c('collider_2025: Title').t`Install`}
                    body={c('collider_2025: Info').t`macOS, Linux or Windows.`}
                />
                <InstallStep
                    step={2}
                    title={c('collider_2025: Title').t`Sign in`}
                    body={c('collider_2025: Info').t`With ${BRAND_NAME}, the first time you run ${LUMO_CODE_COMMAND}.`}
                />
                <InstallStep
                    step={3}
                    title={c('collider_2025: Title').t`Ask in your project`}
                    body={c('collider_2025: Info').t`Run ${LUMO_CODE_COMMAND} in a folder and ask in plain words.`}
                />
            </div>

            <ApiBaseUrlBar
                label={c('collider_2025: Label').t`macOS · Linux`}
                url={LUMO_CODE_INSTALL_COMMAND}
                fullWidth
            />

            <ButtonLike
                as={Href}
                href={LUMO_CODE_WEBSITE_URL}
                shape="solid"
                color="weak"
                className="inline-flex items-center gap-2 self-start"
            >
                <LumoIcon name="ExternalLink" size={16} strokeWidth={1.4} aria-hidden />
                {c('collider_2025: Action').t`Visit the ${LUMO_CODE_NAME} website`}
            </ButtonLike>
        </article>
    </section>
);
