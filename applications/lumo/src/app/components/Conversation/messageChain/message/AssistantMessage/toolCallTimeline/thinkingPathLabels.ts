import { c, msgid } from 'ttag';

import { BRAND_NAME } from '@proton/shared/lib/constants';
import { languageCode, localeCode } from '@proton/shared/lib/i18n';
import { getIntlLocale } from '@proton/shared/lib/i18n/helper';

import { ASK_USER_QUESTIONS_TOOL_NAME } from '../../../../../../features/client-tools/askUserQuestionsTool/askUserQuestionsTool';
import {
    ANALYZE_FILE_TOOL_NAME,
    READ_KNOWLEDGE_TOOL_NAME,
    SEARCH_KNOWLEDGE_TOOL_NAME,
} from '../../../../../../features/client-tools/retrievalTool/schema';
import type { ToolCallAnnouncement, ToolCallData } from '../../../../../../lib/toolCall/types';
import { isWebExtractToolCallData } from '../../../../../../lib/toolCall/types';
import type { KnowledgeStepDetails } from './knowledgeStepDetails';

export type ThinkingStep =
    | { type: 'reasoning'; content: string; isActive: boolean }
    | {
          type: 'tool_call';
          toolCall: ToolCallData | ToolCallAnnouncement;
          result?: string;
          isActive: boolean;
          /** For knowledge lookups, which run on the client and carry no typed call data. */
          knowledge?: KnowledgeStepDetails;
      };

type ThinkingPhase =
    | 'reasoning'
    | 'web_search'
    | 'weather'
    | 'finance'
    | 'describe_image'
    | 'generate_image'
    | 'edit_image'
    | 'proton_info'
    | 'web_extract'
    | 'create_artifact'
    | 'use_skill'
    | 'knowledge'
    | 'analyze'
    | 'ask_user_questions'
    | 'other';

function hashString(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
        hash = (hash << 5) - hash + value.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash);
}

function pickStable<T>(items: readonly T[], seed: string): T {
    return items[hashString(seed) % items.length];
}

function toolCallToPhase(toolCall: ToolCallData | ToolCallAnnouncement): ThinkingPhase {
    switch (toolCall.name) {
        case 'web_search':
            return 'web_search';
        case 'weather':
            return 'weather';
        case 'stock':
        case 'cryptocurrency':
            return 'finance';
        case 'describe_image':
            return 'describe_image';
        case 'generate_image':
            return 'generate_image';
        case 'edit_image':
            return 'edit_image';
        case 'proton_info':
            return 'proton_info';
        case 'web_extract':
            return 'web_extract';
        case 'create_artifact':
            return 'create_artifact';
        case 'use_skill':
        case 'read_skill_file':
            return 'use_skill';
        case SEARCH_KNOWLEDGE_TOOL_NAME:
        case READ_KNOWLEDGE_TOOL_NAME:
            return 'knowledge';
        case ANALYZE_FILE_TOOL_NAME:
            return 'analyze';
        case ASK_USER_QUESTIONS_TOOL_NAME:
            return 'ask_user_questions';
        default:
            return 'other';
    }
}

function stepToPhase(step: ThinkingStep): ThinkingPhase {
    switch (step.type) {
        case 'reasoning':
            return 'reasoning';
        case 'tool_call':
            return toolCallToPhase(step.toolCall);
        default: {
            const exhaustive: never = step;
            return exhaustive;
        }
    }
}

const COUNTED_PHASE_LABELS = {
    weather: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(
                  msgid`Looking up the forecast`,
                  `Looking up weather forecasts`,
                  count
              )
            : c('collider_2025:Reasoning').ngettext(msgid`Checked the weather`, `Checked weather forecasts`, count),
    describe_image: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(msgid`Looking at your image`, `Looking at your images`, count)
            : c('collider_2025:Reasoning').ngettext(msgid`Looked at your image`, `Looked at your images`, count),
    generate_image: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(msgid`Creating an image`, `Creating images`, count)
            : c('collider_2025:Reasoning').ngettext(msgid`Created an image`, `Created images`, count),
    edit_image: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(msgid`Editing an image`, `Editing images`, count)
            : c('collider_2025:Reasoning').ngettext(msgid`Edited an image`, `Edited images`, count),
    web_extract: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(msgid`Reading a web page`, `Reading web pages`, count)
            : c('collider_2025:Reasoning').ngettext(msgid`Read a web page`, `Read web pages`, count),
    analyze: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(msgid`Analysing a file`, `Analysing files`, count)
            : c('collider_2025:Reasoning').ngettext(msgid`Analysed a file`, `Analysed files`, count),
    other: (active: boolean, count: number) =>
        active
            ? c('collider_2025:Reasoning').ngettext(msgid`Using a tool`, `Using tools`, count)
            : c('collider_2025:Reasoning').ngettext(msgid`Used a tool`, `Used tools`, count),
};

type CountedPhase = keyof typeof COUNTED_PHASE_LABELS;

const PHASE_ACTIVE: Record<Exclude<ThinkingPhase, CountedPhase>, readonly (() => string)[]> = {
    reasoning: [
        () => c('collider_2025:Reasoning').t`Thinking`,
        () => c('collider_2025:Reasoning').t`Working through this`,
    ],
    web_search: [
        () => c('collider_2025:Reasoning').t`Searching the web`,
        () => c('collider_2025:Reasoning').t`Looking things up online`,
    ],
    finance: [
        () => c('collider_2025:Reasoning').t`Looking up market data`,
        () => c('collider_2025:Reasoning').t`Checking prices`,
    ],
    proton_info: [() => c('collider_2025:Reasoning').t`Checking ${BRAND_NAME} knowledge`],
    create_artifact: [() => c('collider_2025:Reasoning').t`Working in your canvas`],
    use_skill: [() => c('collider_2025:Reasoning').t`Consulting skill instructions`],
    knowledge: [() => c('collider_2025:Reasoning').t`Searching your files and chats`],
    ask_user_questions: [() => c('collider_2025:Reasoning').t`Preparing to ask for your input`],
};

const PHASE_COMPLETE: Record<Exclude<ThinkingPhase, CountedPhase>, readonly (() => string)[]> = {
    reasoning: [
        () => c('collider_2025:Reasoning').t`Thought this through`,
        () => c('collider_2025:Reasoning').t`Worked through your question`,
    ],
    web_search: [
        () => c('collider_2025:Reasoning').t`Searched the web`,
        () => c('collider_2025:Reasoning').t`Looked things up online`,
    ],
    finance: [
        () => c('collider_2025:Reasoning').t`Looked up market data`,
        () => c('collider_2025:Reasoning').t`Checked prices`,
    ],
    proton_info: [() => c('collider_2025:Reasoning').t`Checked ${BRAND_NAME} knowledge`],
    create_artifact: [() => c('collider_2025:Reasoning').t`Worked in your canvas`],
    use_skill: [() => c('collider_2025:Reasoning').t`Consulted skill instructions`],
    knowledge: [() => c('collider_2025:Reasoning').t`Searched your files and chats`],
    ask_user_questions: [() => c('collider_2025:Reasoning').t`Asked for your input`],
};

/** Counts distinct page URLs across this group's extraction calls. */
function countWebPages(steps: ThinkingStep[]): number {
    const urls = new Set<string>();
    for (const step of steps) {
        if (step.type !== 'tool_call' || !isWebExtractToolCallData(step.toolCall)) continue;

        const requestedUrls = step.toolCall.arguments.urls;
        if (Array.isArray(requestedUrls)) {
            for (const url of requestedUrls) {
                if (typeof url === 'string' && url.length > 0) urls.add(url);
            }
        }
    }
    return urls.size;
}

/** Narrows phases to those with a translatable singular and plural label. */
function isCountedPhase(phase: ThinkingPhase): phase is CountedPhase {
    return Object.hasOwn(COUNTED_PHASE_LABELS, phase);
}

function getPhaseLabel(phase: ThinkingPhase, count: number, seed: string, active: boolean): string {
    if (isCountedPhase(phase)) {
        return COUNTED_PHASE_LABELS[phase](active, count);
    }

    const options = active ? PHASE_ACTIVE[phase] : PHASE_COMPLETE[phase];
    return pickStable(options, `${seed}:${phase}:${active ? 'active' : 'complete'}`)();
}

/** Formats an English action inside a header while preserving casing chosen by other locales. */
function formatFollowingAction(action: string): string {
    return languageCode === 'en' ? action.charAt(0).toLowerCase() + action.slice(1) : action;
}

/** Joins translated action phrases while preserving their timeline order. */
function joinActions(actions: string[]): string {
    if (actions.length < 2) return actions[0] ?? '';

    const formattedActions = [actions[0], ...actions.slice(1).map(formatFollowingAction)];
    const parts = new Intl.ListFormat(getIntlLocale(localeCode), { type: 'conjunction' }).formatToParts(
        formattedActions
    );
    // Keep the locale's punctuation between earlier actions and translate the final join separately.
    const leadingActions = parts
        .slice(0, -2)
        .map((part) => part.value)
        .join('');
    const lastAction = formattedActions[formattedActions.length - 1];

    // translator: Joins the earlier activity or list of activities to the final activity in a timeline header, such as "Read web pages and thought this through". "And" signals what happened next, like "and then". Keep the earlier activities first.
    return c('collider_2025:Reasoning').t`${leadingActions} and ${lastAction}`;
}

/** Summarizes each phase once, in the order it first appears in the timeline. */
export function getThinkingPathHeader(steps: ThinkingStep[], messageId: string, active: boolean): string {
    const seed = `${messageId}:thinking-header`;
    const relevantSteps = active ? steps.filter((step) => step.isActive) : steps;
    const phaseCounts = new Map<ThinkingPhase, number>();
    for (const step of relevantSteps) {
        const phase = stepToPhase(step);
        phaseCounts.set(phase, (phaseCounts.get(phase) ?? 0) + 1);
    }
    if (active && !phaseCounts.size) phaseCounts.set('reasoning', 1);

    // Page extraction can read several URLs in a single call.
    if (phaseCounts.has('web_extract')) {
        phaseCounts.set('web_extract', Math.max(1, countWebPages(relevantSteps)));
    }

    const actions = Array.from(phaseCounts, ([phase, count]) => getPhaseLabel(phase, count, seed, active));
    const joined = joinActions(actions);

    if (!joined.trim()) {
        return active ? c('collider_2025:Reasoning').t`Thinking` : c('collider_2025:Reasoning').t`Thought this through`;
    }

    return joined;
}
