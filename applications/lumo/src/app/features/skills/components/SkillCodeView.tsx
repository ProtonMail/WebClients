import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { LazyProgressiveMarkdownRenderer } from '../../../components/LumoMarkdown/LazyMarkdownComponents';
import { Role } from '../../../types';
import { resolveSkillLink } from '../skillLinks';
import { parseSkillMarkdown } from '../skillMarkdown';
import type { WorkspaceFile } from './skillWorkspace';
import { getWorkspaceFileSize } from './skillWorkspace';

import './SkillCodeView.scss';

export type SkillCodeViewMode = 'code' | 'preview';

interface SkillCodeViewProps {
    file: WorkspaceFile;
    mode: SkillCodeViewMode;
    onChange?: (text: string) => void;
    placeholder?: string;
    autoFocus?: boolean;
    /** Every path in the bundle, so relative links in the preview can open other files. */
    filePaths?: string[];
    onOpenFile?: (path: string) => void;
}

const isMarkdownPath = (path: string) => /\.(md|markdown)$/i.test(path);

export const SkillCodeView = ({
    file,
    mode,
    onChange,
    placeholder,
    autoFocus,
    filePaths,
    onOpenFile,
}: SkillCodeViewProps) => {
    const { createNotification } = useNotifications();

    if (file.text === undefined) {
        const size = humanSize({ bytes: getWorkspaceFileSize(file) });
        return (
            <div className="skill-code-view skill-code-view--binary flex items-center justify-center p-6 lumo-body-small lumo-color-glyph-mid">
                {c('collider_2025:Info').t`Binary file, ${size}. It cannot be shown here.`}
            </div>
        );
    }

    if (mode === 'preview' && isMarkdownPath(file.path)) {
        const { frontmatter, body: content } = parseSkillMarkdown(file.text);
        const properties = Object.entries(frontmatter);

        const handleLinkClick = (event: React.MouseEvent<HTMLAnchorElement>, href: string) => {
            event.preventDefault();
            const target = resolveSkillLink(file.path, href, filePaths ?? []);
            if (target.kind === 'file') {
                onOpenFile?.(target.path);
            } else if (target.kind === 'external') {
                window.open(target.url, '_blank', 'noopener,noreferrer');
            } else if (target.kind === 'missing') {
                createNotification({
                    type: 'warning',
                    text: c('collider_2025:Info').t`${target.path} isn't part of this skill`,
                });
            }
        };

        return (
            <div className="skill-code-view skill-code-view--preview overflow-auto">
                <div className="skill-code-view__document pt-6 pb-10 px-8 mx-auto">
                    {properties.length > 0 && (
                        <dl className="skill-code-view__properties mx-0 mt-0 mb-7 py-2.5 border lumo-body-small lumo-bg-control-fill">
                            {properties.map(([key, value]) => (
                                <div key={key} className="flex flex-nowrap gap-4">
                                    <dt className="skill-code-view__property-key shrink-0 lumo-color-glyph-mid">
                                        {key}
                                    </dt>
                                    <dd className="m-0 min-w-0 text-break">{value}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    <LazyProgressiveMarkdownRenderer
                        content={content}
                        isStreaming={false}
                        enableVegaCharts={false}
                        handleLinkClick={handleLinkClick}
                        message={{
                            id: `skill-file-${file.path}`,
                            content,
                            role: Role.Assistant,
                            conversationId: '',
                            createdAt: new Date(0).toISOString(),
                        }}
                    />
                </div>
            </div>
        );
    }

    const lineCount = Math.max(1, file.text.split('\n').length);

    return (
        <div className="skill-code-view overflow-auto lumo-body-small lumo-font-mono">
            <div className="skill-code-view__layout relative">
                <span aria-hidden className="skill-code-view__spacer pl-4 pr-3">
                    {lineCount}
                </span>
                <div
                    aria-hidden
                    className="skill-code-view__gutter absolute py-3 pl-4 pr-3 text-right lumo-color-glyph-mid"
                >
                    {Array.from({ length: lineCount }, (_, i) => (
                        <div key={i}>{i + 1}</div>
                    ))}
                </div>
                <div className="skill-code-view__content">
                    <div className="skill-code-view__field relative">
                        {/* The hidden copy sizes the textarea, including an empty final line. */}
                        <div aria-hidden className="skill-code-view__sizer py-3 pr-4">
                            {file.text + '\u200b'}
                        </div>
                        <textarea
                            className="skill-code-view__textarea absolute w-full h-full py-3 pl-0 pr-4 border-none bg-transparent lumo-color-glyph"
                            value={file.text}
                            readOnly={!onChange}
                            onChange={(event) => onChange?.(event.target.value)}
                            placeholder={placeholder}
                            spellCheck={false}
                            aria-label={file.path}
                            // eslint-disable-next-line jsx-a11y/no-autofocus
                            autoFocus={autoFocus}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};
