import { useCallback, useEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import type { CodeLang } from './lumoApiDocs.config';

import './ApiDocsCodeBlock.scss';

const LANG_ORDER: CodeLang[] = ['curl', 'python', 'typescript', 'rust'];

const LANG_LABEL: Record<CodeLang, string> = {
    curl: 'cURL',
    python: 'Python',
    typescript: 'TypeScript',
    rust: 'Rust',
};

interface ApiDocsCodeBlockProps {
    codeByLang: Record<CodeLang, string>;
    /** Shared by every sample on the page so the reader's choice carries over. */
    lang: CodeLang;
    onLangChange: (lang: CodeLang) => void;
}

export const ApiDocsCodeBlock = ({ codeByLang, lang, onLangChange }: ApiDocsCodeBlockProps) => {
    const [copied, setCopied] = useState(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => () => clearTimeout(timeoutRef.current), []);

    const code = codeByLang[lang] ?? '';

    const handleCopy = useCallback(() => {
        void navigator.clipboard.writeText(code).then(() => {
            setCopied(true);
            clearTimeout(timeoutRef.current);
            timeoutRef.current = setTimeout(() => setCopied(false), 1500);
        });
    }, [code]);

    return (
        <div className="api-docs-code-block flex flex-column flex-nowrap gap-2">
            <div className="flex flex-wrap items-center gap-1">
                <fieldset className="api-docs-button-group flex flex-wrap flex-1 gap-1">
                    <legend className="sr-only">{c('collider_2025: Label').t`Language`}</legend>
                    {LANG_ORDER.map((l) => (
                        <button
                            key={l}
                            type="button"
                            className={clsx(
                                'api-docs-code-block__lang px-2.5 radius-8',
                                lang === l
                                    ? 'is-active lumo-label-medium lumo-color-glyph'
                                    : 'lumo-body-small lumo-color-glyph-mid'
                            )}
                            aria-pressed={lang === l}
                            onClick={() => onLangChange(l)}
                        >
                            {LANG_LABEL[l]}
                        </button>
                    ))}
                </fieldset>
                <Button
                    shape="ghost"
                    color="weak"
                    size="small"
                    className="inline-flex items-center gap-2"
                    onClick={handleCopy}
                    type="button"
                >
                    <LumoIcon name={copied ? 'Check' : 'Copy'} size={16} strokeWidth={1.4} aria-hidden />
                    {copied ? c('Action').t`Copied` : c('Action').t`Copy`}
                </Button>
            </div>
            <pre
                className={`api-docs-code-block-pre api-docs-code-block-pre-${lang} m-0 px-4 radius-12 lumo-body-small lumo-font-mono lumo-color-glyph-inverse lumo-bg-panel-inverse`}
            >
                <code>{code}</code>
            </pre>
        </div>
    );
};
