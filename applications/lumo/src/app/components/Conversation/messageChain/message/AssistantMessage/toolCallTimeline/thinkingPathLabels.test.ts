import { addLocale, useLocale } from 'ttag';

import { setLocales } from '@proton/shared/lib/i18n';

import { type ThinkingStep, getThinkingPathHeader } from './thinkingPathLabels';

it('leaves punctuation off the active thinking header', () => {
    const reasoning: ThinkingStep = { type: 'reasoning', content: 'Consider the sources.', isActive: true };

    expect(getThinkingPathHeader([reasoning], 'm1', true)).toMatch(/^(Thinking|Working through this)$/);
});

it.each([
    ['weather', 'Checked the weather', 'Checked weather forecasts', 'Looking up weather forecasts'],
    ['describe_image', 'Looked at your image', 'Looked at your images', 'Looking at your images'],
    ['generate_image', 'Created an image', 'Created images', 'Creating images'],
    ['edit_image', 'Edited an image', 'Edited images', 'Editing images'],
    ['analyze_file', 'Analysed a file', 'Analysed files', 'Analysing files'],
    ['unknown_tool', 'Used a tool', 'Used tools', 'Using tools'],
])('uses singular and plural labels for %s', (name, singular, plural, activePlural) => {
    const step: ThinkingStep = { type: 'tool_call', toolCall: { name }, isActive: false };
    const activeStep = { ...step, isActive: true };

    expect(getThinkingPathHeader([step], 'm1', false)).toBe(singular);
    expect(getThinkingPathHeader([step, step], 'm1', false)).toBe(plural);
    expect(getThinkingPathHeader([activeStep, activeStep], 'm1', true)).toBe(activePlural);
});

it('uses the singular progress label when only one step of the same kind is active', () => {
    const complete: ThinkingStep = { type: 'tool_call', toolCall: { name: 'analyze_file' }, isActive: false };

    expect(getThinkingPathHeader([complete, { ...complete, isActive: true }], 'm1', true)).toBe('Analysing a file');
});

it.each([
    [['use_skill', 'read_skill_file'], 'Consulted skill instructions'],
    [['create_artifact', 'create_artifact'], 'Worked in your canvas'],
    [['ask_user_questions'], 'Asked for your input'],
] as const)('uses wording without an item count for %j', (toolNames, expected) => {
    const steps: ThinkingStep[] = toolNames.map((name) => ({ type: 'tool_call', toolCall: { name }, isActive: false }));

    expect(getThinkingPathHeader(steps, 'm1', false)).toBe(expected);
});

it('joins translated activities in sequence using locale-specific punctuation and wording', () => {
    addLocale('zh_CN', {
        charset: 'utf-8',
        headers: { 'plural-forms': 'nplurals=1; plural=0;' },
        contexts: {
            'collider_2025:Reasoning': {
                'Read a web page': ['查阅网页'],
                'Analysed a file': ['分析文件'],
                'Thought this through': ['完成思考'],
                'Worked through your question': ['完成思考'],
                '${0} and ${1}': ['${0}且${1}'],
            },
        },
    });
    useLocale('zh_CN');
    setLocales({ localeCode: 'zh_CN', languageCode: 'zh' });
    try {
        const readWeb: ThinkingStep = { type: 'tool_call', toolCall: { name: 'web_extract' }, isActive: false };
        const analyzeFile: ThinkingStep = { type: 'tool_call', toolCall: { name: 'analyze_file' }, isActive: false };
        const reasoning: ThinkingStep = { type: 'reasoning', content: 'Consider the sources.', isActive: false };

        expect(getThinkingPathHeader([readWeb, reasoning], 'm1', false)).toBe('查阅网页且完成思考');
        expect(getThinkingPathHeader([readWeb, analyzeFile, reasoning], 'm1', false)).toBe(
            '查阅网页、分析文件且完成思考'
        );
    } finally {
        useLocale('en_US');
        setLocales({ localeCode: 'en_US', languageCode: 'en' });
    }
});
