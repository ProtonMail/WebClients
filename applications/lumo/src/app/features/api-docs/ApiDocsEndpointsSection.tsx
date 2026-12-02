import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { ApiChatToolsGuide } from './ApiChatToolsGuide';
import { ApiDocsCodeBlock } from './ApiDocsCodeBlock';
import {
    ApiDocsParamTable,
    ApiDocsSectionHeader,
    ApiTag,
    MethodBadge,
    StatusTag,
    withInlineCode,
} from './ApiDocsElements';
import type {
    ApiDocEndpoint,
    ApiDocEndpointGroup,
    ApiDocServerTool,
    ChatExampleVariant,
    CodeLang,
} from './lumoApiDocs.config';

const CHAT_EXAMPLE_LABELS: Record<ChatExampleVariant, () => string> = {
    basic: () => c('collider_2025: Label').t`Basic`,
    tool_call: () => c('collider_2025: Label').t`Server-side tools`,
    custom_tools: () => c('collider_2025: Label').t`Custom tools`,
};

export const getEndpointGroupTitle = (groupId: string) => {
    switch (groupId) {
        case 'chat':
            return c('collider_2025: Title').t`Chat`;
        case 'models':
            return c('collider_2025: Title').t`Models`;
        default:
            return groupId;
    }
};

interface ExampleChipsProps {
    value: ChatExampleVariant;
    onChange: (value: ChatExampleVariant) => void;
}

const ExampleChips = ({ value, onChange }: ExampleChipsProps) => (
    <fieldset className="api-docs-button-group flex flex-wrap gap-2">
        <legend className="sr-only">{c('collider_2025: Label').t`Example`}</legend>
        {(Object.keys(CHAT_EXAMPLE_LABELS) as ChatExampleVariant[]).map((key) => {
            const isActive = key === value;
            return (
                <Button
                    key={key}
                    shape="outline"
                    color="weak"
                    size="small"
                    pill
                    className={clsx(
                        'api-docs-example-chip flex flex-nowrap items-center gap-1.5',
                        isActive && 'is-active'
                    )}
                    aria-pressed={isActive}
                    onClick={() => onChange(key)}
                >
                    {isActive ? <LumoIcon name="Check" size={16} strokeWidth={1.4} className="shrink-0" /> : null}
                    {CHAT_EXAMPLE_LABELS[key]()}
                </Button>
            );
        })}
    </fieldset>
);

interface Props {
    groups: ApiDocEndpointGroup[];
    chatExamples: Record<ChatExampleVariant, Record<CodeLang, string>>;
    chatExample: ChatExampleVariant;
    onChatExampleChange: (value: ChatExampleVariant) => void;
    codeLang: CodeLang;
    onCodeLangChange: (lang: CodeLang) => void;
    serverTools: ApiDocServerTool[];
    imageMessageExample: string;
}

export const ApiDocsEndpointsSection = ({
    groups,
    serverTools,
    imageMessageExample,
    chatExamples,
    chatExample,
    onChatExampleChange,
    codeLang,
    onCodeLangChange,
}: Props) => {
    const renderEndpoint = (endpoint: ApiDocEndpoint, showDescription: boolean) => (
        <section
            key={endpoint.id}
            id={endpoint.id}
            className="api-docs-page-section-anchor flex flex-column flex-nowrap gap-6"
        >
            <div className="flex flex-wrap items-center gap-2">
                <MethodBadge method={endpoint.method} />
                <code className="lumo-title-medium lumo-font-mono lumo-color-glyph">{endpoint.path}</code>
                <StatusTag status={endpoint.status} />
                {endpoint.openaiCompatible && (
                    <ApiTag tone="info">{c('collider_2025: Badge').t`OpenAI-compatible`}</ApiTag>
                )}
            </div>
            {showDescription && <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{endpoint.description}</p>}
            {endpoint.parameters && endpoint.parameters.length > 0 && (
                <ApiDocsParamTable
                    title={c('collider_2025: Title').t`Parameters`}
                    rows={endpoint.parameters.map((parameter) => ({
                        name: parameter.name,
                        type: parameter.type,
                        required: parameter.required,
                        defaultValue: parameter.default,
                        description: withInlineCode(parameter.description),
                    }))}
                />
            )}
            {endpoint.id === 'ep-chat-completions' && (
                <>
                    <ExampleChips value={chatExample} onChange={onChatExampleChange} />
                    <ApiChatToolsGuide
                        variant={chatExample}
                        serverTools={serverTools}
                        imageMessageExample={imageMessageExample}
                    />
                    <ApiDocsCodeBlock
                        codeByLang={chatExamples[chatExample]}
                        lang={codeLang}
                        onLangChange={onCodeLangChange}
                    />
                </>
            )}
            {endpoint.examples && (
                <ApiDocsCodeBlock codeByLang={endpoint.examples} lang={codeLang} onLangChange={onCodeLangChange} />
            )}
        </section>
    );

    return (
        <>
            {groups.map((group) => {
                const [onlyEndpoint] = group.endpoints.length === 1 ? group.endpoints : [];
                return (
                    <section key={group.id} className="flex flex-column flex-nowrap gap-6">
                        <ApiDocsSectionHeader
                            title={getEndpointGroupTitle(group.id)}
                            description={onlyEndpoint?.description}
                        />
                        {group.endpoints.map((endpoint) => renderEndpoint(endpoint, !onlyEndpoint))}
                    </section>
                );
            })}
        </>
    );
};
