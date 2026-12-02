import type { ReactNode } from 'react';

import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { type IconName, LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { ApiDocsNotice, InlineCode } from './ApiDocsElements';
import type { ApiDocServerTool, ChatExampleVariant } from './lumoApiDocs.config';

import './ApiChatToolsGuide.scss';
import './ApiDocsCodeBlock.scss';

const Paragraph = ({ children }: { children: ReactNode }) => (
    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{children}</p>
);

const Disclosure = ({ title, children }: { title: string; children: ReactNode }) => (
    <details className="api-docs-disclosure overflow-hidden border lumo-border radius-12">
        <summary className="api-docs-disclosure__summary flex flex-nowrap items-center gap-2 px-4 py-2.5 lumo-label-large lumo-color-glyph">
            <LumoIcon
                name="ChevronRight"
                size={16}
                strokeWidth={1.4}
                className="api-docs-disclosure__chevron shrink-0"
                aria-hidden
            />
            {title}
        </summary>
        <div className="flex flex-column flex-nowrap gap-3 px-4 pb-4">{children}</div>
    </details>
);

const TOOL_ICONS: Partial<Record<ApiDocServerTool['name'], IconName>> = {
    web_search: 'Search',
    web_extract: 'Globe',
    weather: 'CloudSun',
    stock: 'ChartLine',
    cryptocurrency: 'Bitcoin',
    proton_info: 'ShieldCheck',
    generate_image: 'ImagePlus',
    edit_image: 'WandSparkles',
    describe_image: 'ScanEye',
};

const ServerToolGrid = ({ tools }: { tools: ApiDocServerTool[] }) => (
    <ul className="api-docs-tool-grid unstyled w-full m-0">
        {tools.map((tool) => (
            <li
                key={tool.name}
                className="flex flex-nowrap items-start gap-3 p-3 border lumo-border radius-12 lumo-bg-panel-elevated"
            >
                <span className="api-docs-tool-grid__icon flex shrink-0 items-center justify-center radius-8 lumo-color-glyph lumo-bg-control-fill-mid">
                    <LumoIcon name={TOOL_ICONS[tool.name] ?? 'Wrench'} size={16} strokeWidth={1.4} aria-hidden />
                </span>
                <span className="flex flex-column flex-nowrap gap-0.5 min-w-0">
                    <code className="lumo-body-small lumo-font-mono lumo-color-glyph">{tool.name}</code>
                    <span className="lumo-body-small lumo-color-glyph-mid">{tool.description}</span>
                </span>
            </li>
        ))}
    </ul>
);

const ServerToolsGuide = ({
    tools,
    imageMessageExample,
}: {
    tools: ApiDocServerTool[];
    imageMessageExample: string;
}) => {
    const nameOnlyTool = <InlineCode key="name-only">{'{"name": "web_search"}'}</InlineCode>;
    const imageUrlPart = <InlineCode key="image-url">image_url</InlineCode>;
    const imageMarker = <InlineCode key="image-marker">{'<lumo-image id="..." />'}</InlineCode>;
    const imageDataEvent = <InlineCode key="image-data">lumo.image_data</InlineCode>;
    const toolCallEvent = <InlineCode key="tool-call">chat.tool_call</InlineCode>;
    const toolResultEvent = <InlineCode key="tool-result">chat.tool_result</InlineCode>;
    const toolCallsDelta = <InlineCode key="tool-calls-delta">delta.tool_calls</InlineCode>;
    const toolCallsField = <InlineCode key="tool-calls-field">tool_calls</InlineCode>;
    const toolRole = <InlineCode key="tool-role">tool</InlineCode>;

    return (
        <>
            <Paragraph>
                {c('collider_2025: Info')
                    .jt`${LUMO_SHORT_APP_NAME} runs these tools and the model carries on with its answer in the same request, so you implement nothing. Enable each one by name in tools, as an object such as ${nameOnlyTool}: a bare string is rejected.`}
            </Paragraph>
            <ServerToolGrid tools={tools} />
            <Disclosure title={c('collider_2025: Title').t`Working with images`}>
                <Paragraph>
                    {c('collider_2025: Info')
                        .jt`Generated and edited images arrive as ${imageDataEvent} stream events holding a base64-encoded PNG, so enable streaming when you use the image tools: a request without streaming that produces an image fails.`}
                </Paragraph>
                <Paragraph>
                    {c('collider_2025: Info')
                        .jt`Send images as ${imageUrlPart} content parts holding a base64 data URL (PNG, JPEG, GIF or WebP); remote URLs are not supported. Every image gets an ID, which the image tools take. To choose it, put one ${imageMarker} marker per image in the text of the same message: markers are matched to images by position. Images without a marker get a generated ID. To keep working on an image ${LUMO_SHORT_APP_NAME} generated, send it back in the assistant message that produced it, with the id from its ${imageDataEvent} event. Keep to 10 images or fewer per request.`}
                </Paragraph>
                <pre className="api-docs-code-block-pre m-0 px-4 radius-12 lumo-body-small lumo-font-mono lumo-color-glyph-inverse lumo-bg-panel-inverse">
                    <code>{imageMessageExample}</code>
                </pre>
            </Disclosure>
            <Disclosure title={c('collider_2025: Title').t`Streaming tool events`}>
                <Paragraph>
                    {c('collider_2025: Info')
                        .jt`Besides standard chunks, a streamed response can contain ${toolCallEvent} events when a server-side tool call starts and ${toolResultEvent} events when it finishes, paired by id. ${LUMO_SHORT_APP_NAME} has already run those tools: use the events to show progress or sources. Calls to your own functions only arrive in ${toolCallsDelta}. Skip any event you do not recognise.`}
                </Paragraph>
                <Paragraph>
                    {c('collider_2025: Info')
                        .jt`To continue a streamed conversation, add the server-side tool calls to the messages you send next: an assistant message with the text streamed before the calls and their ${toolCallsField} (arguments as a JSON string), one ${toolRole} message per result (content as a JSON string), then the text streamed after the results as another assistant message.`}
                </Paragraph>
            </Disclosure>
        </>
    );
};

const CustomToolsGuide = () => {
    const functionTool = <InlineCode key="function">{'{"type": "function", ...}'}</InlineCode>;
    const toolCallsReason = <InlineCode key="tool-calls">{'finish_reason: "tool_calls"'}</InlineCode>;
    const toolRole = <InlineCode key="tool-role">tool</InlineCode>;
    const toolCallId = <InlineCode key="tool-call-id">tool_call_id</InlineCode>;

    return (
        <>
            <Paragraph>
                {c('collider_2025: Info')
                    .jt`Custom tools are functions in your own code, described in the OpenAI function format ${functionTool}. You can mix them with server-side tools in one request.`}
            </Paragraph>
            <Paragraph>
                {c('collider_2025: Info')
                    .jt`${LUMO_SHORT_APP_NAME} never runs your functions. When the model wants one, the response ends with ${toolCallsReason} and lists the calls with their JSON-encoded arguments. Run them, then repeat the request with the assistant message you received and one ${toolRole} message per call, matched by ${toolCallId}. Send the same tools again, and loop until the model stops asking.`}
            </Paragraph>
            <ApiDocsNotice>
                {c('collider_2025: Info')
                    .t`Treat tool arguments as untrusted input. Validate them before acting, and ask the user to confirm anything destructive or costly.`}
            </ApiDocsNotice>
        </>
    );
};

interface Props {
    variant: ChatExampleVariant;
    serverTools: ApiDocServerTool[];
    imageMessageExample: string;
}

/** Explains the tools used by the selected chat completions example, next to its code. */
export const ApiChatToolsGuide = ({ variant, serverTools, imageMessageExample }: Props) => {
    if (variant === 'tool_call') {
        return <ServerToolsGuide tools={serverTools} imageMessageExample={imageMessageExample} />;
    }
    if (variant === 'custom_tools') {
        return <CustomToolsGuide />;
    }
    return null;
};
