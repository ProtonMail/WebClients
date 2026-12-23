import type { ReactNode } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import type { HttpMethod } from './lumoApiDocs.config';

export const MethodBadge = ({ method }: { method: HttpMethod }) => (
    <span className={clsx('api-docs-method shrink-0 px-1.5 py-0.5', `api-docs-method--${method.toLowerCase()}`)}>
        {method}
    </span>
);

export type ApiTagTone = 'neutral' | 'success' | 'warning' | 'info';

export const ApiTag = ({ tone = 'neutral', children }: { tone?: ApiTagTone; children: ReactNode }) => (
    <span
        className={clsx(
            'api-docs-tag inline-flex shrink-0 px-2 py-0.5 lumo-label-small text-nowrap',
            `api-docs-tag--${tone}`
        )}
    >
        {children}
    </span>
);

export const StatusTag = ({ status }: { status: 'ga' | 'beta' }) =>
    status === 'ga' ? (
        <ApiTag tone="success">{c('collider_2025: Badge').t`GA`}</ApiTag>
    ) : (
        <ApiTag tone="warning">{c('collider_2025: Badge').t`Beta`}</ApiTag>
    );

export const InlineCode = ({ children }: { children: ReactNode }) => (
    <code className="api-docs-inline-code px-1 radius-4 lumo-font-mono lumo-bg-control-fill">{children}</code>
);

/** Renders `backtick` spans of a plain config string as inline code. */
export const withInlineCode = (text: string): ReactNode =>
    text
        .split(/(`[^`]+`)/)
        .map((part, index) =>
            part.startsWith('`') && part.endsWith('`') && part.length > 1 ? (
                <InlineCode key={index}>{part.slice(1, -1)}</InlineCode>
            ) : (
                part
            )
        );

interface SectionHeaderProps {
    id?: string;
    title: string;
    description?: ReactNode;
}

export const ApiDocsSectionHeader = ({ id, title, description }: SectionHeaderProps) => (
    <header className="flex flex-column flex-nowrap gap-0.5">
        <h2 id={id} className="m-0 lumo-title-large lumo-color-glyph">
            {title}
        </h2>
        {description ? <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{description}</p> : null}
    </header>
);

export interface ApiDocsParamRow {
    name: string;
    type: string;
    required?: boolean;
    defaultValue?: string;
    description: ReactNode;
}

export const ApiDocsParamTable = ({ title, rows }: { title: string; rows: ApiDocsParamRow[] }) => (
    <div className="overflow-hidden border lumo-border radius-16 lumo-bg-panel-elevated">
        <div className="px-4 py-2.5 lumo-label-small lumo-color-glyph-mid lumo-bg-control-fill-low">{title}</div>
        {rows.map((row) => (
            <div key={row.name} className="api-docs-param flex gap-4 px-4 py-3 border-top lumo-border">
                <div className="api-docs-param__name flex flex-column flex-nowrap shrink-0 gap-0.5 min-w-0">
                    <code className="lumo-body-small lumo-font-mono lumo-color-glyph">{row.name}</code>
                    <span className="lumo-label-small lumo-font-mono lumo-color-glyph-mid">{row.type}</span>
                    {row.required === true && (
                        <span className="lumo-label-small lumo-color-signal-danger">{c('collider_2025: Label')
                            .t`Required`}</span>
                    )}
                    {row.required === false && (
                        <span className="lumo-label-small lumo-color-glyph-mid">{c('collider_2025: Label')
                            .t`Optional`}</span>
                    )}
                    {row.defaultValue !== undefined && (
                        <span className="lumo-label-small lumo-color-glyph-mid">
                            {c('collider_2025: Label').t`Default: ${row.defaultValue}`}
                        </span>
                    )}
                </div>
                <p className="api-docs-param__description m-0 min-w-0 lumo-body-small lumo-color-glyph">
                    {row.description}
                </p>
            </div>
        ))}
    </div>
);

export const ApiDocsNotice = ({ children }: { children: ReactNode }) => (
    <div
        className="flex flex-nowrap items-center gap-2.5 px-4 py-3 radius-12 lumo-body-large lumo-color-glyph lumo-bg-control-fill"
        role="note"
    >
        <LumoIcon name="ShieldExclamationPoint" size={18} strokeWidth={1.4} className="shrink-0" aria-hidden />
        <p className="m-0">{children}</p>
    </div>
);
