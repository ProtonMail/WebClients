import { createFence } from './fence';
import type { Language, SourceLanguage } from './languages';
import { AUTO_DETECT, getCustomLanguageRule, getLanguagePromptName } from './languages';
import spec from './translationSpec.json';
import type { Gender, TranslationStyle } from './translationStyle';
import { CONTEXT_MAX_LENGTH } from './translationStyle';

interface PromptInput {
    text: string;
    fromImage?: boolean;
    source: SourceLanguage;
    target: Language;
    /**
     * The language to translate into instead when the text is in `target` already, which can only be found out
     * when the source language is detected. Without it, such a text is given back as it is.
     */
    fallbackTarget?: Language;
    style: TranslationStyle;
}

/** Fills the `{{name}}` markers in one pass, so a value that contains a marker is left as it is. */
const fill = (template: string, values: Record<string, string>) =>
    template.replace(/\{\{(\w+)\}\}/g, (marker, name: string) => values[name] ?? marker);

const getGenderRule = (rule: string, gender: Gender) =>
    gender === 'unknown' ? undefined : fill(rule, { gender: spec.genders[gender] });

export const getStyleInstructions = (style: TranslationStyle): string[] => {
    const instructions = [style.type === 'literal' ? spec.rules.translateLiterally : spec.rules.translateNaturally];

    if (style.formality !== 'standard') {
        instructions.push(spec.rules[style.formality]);
    }

    const genderRules = [
        getGenderRule(spec.rules.speakerGender, style.speaker),
        getGenderRule(spec.rules.addresseeGender, style.addressee),
    ].filter((rule) => rule !== undefined);
    instructions.push(...genderRules);

    const context = style.context.trim().slice(0, CONTEXT_MAX_LENGTH);
    if (context) {
        const getRule = () => {
            if (genderRules.length) {
                return spec.rules.contextAfterGender;
            }
            return style.formality === 'standard' ? spec.rules.context : spec.rules.contextAfterFormality;
        };
        // JSON-quoted so the hint cannot close the instructions and add its own.
        instructions.push(fill(getRule(), { context: JSON.stringify(context) }));
    }

    return instructions;
};

/**
 * The wording lives in `translationSpec.json`, which the translation API in Slim-API uses too.
 * The text to translate is fenced and the model is told to treat it as data, so instructions written
 * inside it are translated rather than followed.
 */
export const buildTranslationPrompt = ({
    text,
    source,
    target,
    fallbackTarget,
    style,
    fromImage = false,
}: PromptInput): string => {
    const task = fromImage ? spec.tasks.image : spec.tasks.text;
    const isAutoDetect = source === AUTO_DETECT;
    const fallback = isAutoDetect ? fallbackTarget : undefined;
    const customLanguageRule = getCustomLanguageRule(source, target, fallback);
    const fence = createFence('SOURCE');
    const values = {
        source: isAutoDetect ? spec.unknownSourceName : getLanguagePromptName(source),
        target: getLanguagePromptName(target),
        fallback: fallback === undefined ? '' : getLanguagePromptName(fallback),
        fenceStart: fence.start,
        fenceEnd: fence.end,
    };

    const [dataRule, ...taskRules] = task.rules
        .map((name) =>
            name === 'keepIfAlreadyTranslated' && fallback !== undefined ? 'otherLanguageIfAlreadyTranslated' : name
        )
        .map((name) => fill(spec.rules[name as keyof typeof spec.rules], values));
    const rules = [
        dataRule,
        // Right after the rule that the text is data: the language names are data too.
        ...(customLanguageRule ? [customLanguageRule] : []),
        ...taskRules,
        ...getStyleInstructions(style),
        ...(isAutoDetect ? [spec.rules.detectSourceLanguage] : []),
    ];
    const lines = [fill(task.instruction, values), '', 'Rules:', ...rules.map((rule) => `- ${rule}`)];

    if (!fromImage) {
        lines.push('', fence.start, text, fence.end);
    }

    return lines.join('\n');
};
