import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import type { ApiDocServerTool, ChatExampleVariant } from './lumoApiDocs.config';

import './ApiDocsCodeBlock.scss';

const InlineCode = ({ children }: { children: string }) => (
    <code className="px-1 py-0.5 radius-4 lumo-font-mono lumo-bg-control-fill">{children}</code>
);

const ServerToolTable = ({ title, tools }: { title: string; tools: ApiDocServerTool[] }) => (
    <div className="api-docs-page-param-table mt-4 mb-4 border radius-8">
        <div className="api-docs-page-param-head border-bottom lumo-border py-2 px-4 lumo-label-small lumo-color-glyph-mid lumo-bg-control-fill">
            {title}
        </div>
        {tools.map((tool) => (
            <div key={tool.name} className="api-docs-page-param-row gap-3 py-3 px-4">
                <div>
                    <code className="lumo-font-mono lumo-body-medium">{tool.name}</code>
                    <div className="lumo-font-mono lumo-body-small lumo-color-glyph-mid">{tool.input}</div>
                </div>
                <p className="m-0 lumo-color-glyph-mid">{tool.description}</p>
            </div>
        ))}
    </div>
);

interface Props {
    serverTools: ApiDocServerTool[];
    imageMessageExample: string;
    onViewExample: (variant: ChatExampleVariant) => void;
}

export const ApiToolsSection = ({ serverTools, imageMessageExample, onViewExample }: Props) => {
    const imageUrlPart = <InlineCode key="image-url">image_url</InlineCode>;
    const imageMarker = <InlineCode key="image-marker">{'<lumo-image id="..." />'}</InlineCode>;
    const nameOnlyTool = <InlineCode key="name-only">{'{"name": "web_search"}'}</InlineCode>;
    const functionTool = <InlineCode key="function">{'{"type": "function", ...}'}</InlineCode>;
    const toolCallsReason = <InlineCode key="tool-calls">{'finish_reason: "tool_calls"'}</InlineCode>;
    const toolRole = <InlineCode key="tool-role">tool</InlineCode>;
    const toolCallId = <InlineCode key="tool-call-id">tool_call_id</InlineCode>;
    const imageDataEvent = <InlineCode key="image-data">lumo.image_data</InlineCode>;
    const toolCallEvent = <InlineCode key="tool-call">chat.tool_call</InlineCode>;
    const toolResultEvent = <InlineCode key="tool-result">chat.tool_result</InlineCode>;
    const toolCallsDelta = <InlineCode key="tool-calls-delta">delta.tool_calls</InlineCode>;
    const toolCallsField = <InlineCode key="tool-calls-field">tool_calls</InlineCode>;

    return (
        <section id="tools" className="api-docs-page-section-anchor mb-14">
            <h2 className="mt-0 mb-1 lumo-headline-small">{c('collider_2025: Title').t`Tools`}</h2>
            <p className="mb-4 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .jt`Tools let the model look things up, fetch live data, or act in your application. List them in the tools field of a chat completion. Server-side tools are run by ${LUMO_SHORT_APP_NAME} and enabled by name, e.g. ${nameOnlyTool}. Custom tools are functions in your own code, described with the OpenAI function format ${functionTool}. Both kinds can be mixed in one request.`}
            </p>

            <h3 className="mb-1 lumo-headline-small">{c('collider_2025: Title').t`Server-side tools`}</h3>
            <p className="mb-4 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .t`When the model calls a server-side tool, ${LUMO_SHORT_APP_NAME} runs it and the model carries on with its answer within the same request. You implement nothing. Each entry in tools must be an object: a bare string is rejected.`}
            </p>
            <ServerToolTable
                title={c('collider_2025: Title').t`Data tools`}
                tools={serverTools.filter((tool) => tool.category === 'data')}
            />
            <ServerToolTable
                title={c('collider_2025: Title').t`Image tools`}
                tools={serverTools.filter((tool) => tool.category === 'image')}
            />
            <p className="mb-4 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .jt`Generated and edited images arrive as ${imageDataEvent} stream events holding a base64-encoded PNG, so enable streaming when you use the image tools: a request without streaming that produces an image fails.`}
            </p>
            <p className="mb-4 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .jt`Send images as ${imageUrlPart} content parts holding a base64 data URL (PNG, JPEG, GIF or WebP); remote URLs are not supported. Every image gets an ID, which the image tools take. To choose it, put one ${imageMarker} marker per image in the text of the same message: markers are matched to images by position. Images without a marker get a generated ID. To keep working on an image ${LUMO_SHORT_APP_NAME} generated, send it back in the assistant message that produced it, with the id from its ${imageDataEvent} event. Keep to 10 images or fewer per request.`}
            </p>
            <div className="mb-6 overflow-hidden radius-8">
                <pre className="api-docs-code-block-pre lumo-body-small lumo-bg-panel-inverse m-0 py-4 px-5 lumo-color-glyph-inverse lumo-font-mono">
                    <code>{imageMessageExample}</code>
                </pre>
            </div>

            <h3 className="mb-1 lumo-headline-small">{c('collider_2025: Title').t`Custom tools`}</h3>
            <p className="mb-4 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .jt`${LUMO_SHORT_APP_NAME} never runs your functions. When the model wants one, the response ends with ${toolCallsReason} and lists the calls with their JSON-encoded arguments. Run them, then repeat the request with the assistant message you received and one ${toolRole} message per call, matched by ${toolCallId}. Send the same tools again, and loop until the model stops asking.`}
            </p>
            <div className="mb-4 p-4 border radius-12 lumo-bg-panel-elevated">
                <strong>{c('collider_2025: Title').t`Security note:`}</strong>{' '}
                {c('collider_2025: Info')
                    .t`Treat tool arguments as untrusted input. Validate them before acting, and ask the user to confirm anything destructive or costly.`}
            </div>
            <div className="flex flex-wrap gap-2 mb-6">
                <Button size="small" color="weak" shape="ghost" onClick={() => onViewExample('tool_call')}>
                    {c('collider_2025: Action').t`Server-side tools example`}
                </Button>
                <Button size="small" color="weak" shape="ghost" onClick={() => onViewExample('custom_tools')}>
                    {c('collider_2025: Action').t`Mixed tools example`}
                </Button>
            </div>

            <h3 className="mb-1 lumo-headline-small">{c('collider_2025: Title').t`Streaming events`}</h3>
            <p className="m-0 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .jt`Besides standard chunks, a streamed response can contain ${toolCallEvent} events when a server-side tool call starts and ${toolResultEvent} events when it finishes, paired by id. ${LUMO_SHORT_APP_NAME} has already run those tools: use the events to show progress or sources. Calls to your own functions only arrive in ${toolCallsDelta}. Skip any event you do not recognise.`}
            </p>
            <p className="mt-4 mb-0 lumo-color-glyph-mid" style={{ lineHeight: 1.7 }}>
                {c('collider_2025: Info')
                    .jt`To continue a streamed conversation, add the server-side tool calls to the messages you send next: an assistant message with the text streamed before the calls and their ${toolCallsField} (arguments as a JSON string), one ${toolRole} message per result (content as a JSON string), then the text streamed after the results as another assistant message.`}
            </p>
        </section>
    );
};
