import { useCallback, useEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';

import './ApiBaseUrlBar.scss';

interface Props {
    url: string;
    label?: string;
    fullWidth?: boolean;
}

export const ApiBaseUrlBar = ({ url, label, fullWidth }: Props) => {
    const [copied, setCopied] = useState(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => () => clearTimeout(timeoutRef.current), []);

    const handleCopy = useCallback(() => {
        void navigator.clipboard.writeText(url).then(() => {
            setCopied(true);
            clearTimeout(timeoutRef.current);
            timeoutRef.current = setTimeout(() => setCopied(false), 1500);
        });
    }, [url]);

    return (
        <div
            className={clsx(
                'api-docs-base-url-bar flex-wrap items-center gap-2.5 max-w-full py-1.5 pr-1.5 border lumo-border lumo-bg-panel-elevated',
                fullWidth ? 'flex w-full' : 'inline-flex'
            )}
        >
            <span className="lumo-label-small lumo-color-glyph-mid">
                {label ?? c('collider_2025: Label').t`Base URL`}
            </span>
            <code
                className={clsx(
                    'api-docs-base-url-bar__value min-w-0 lumo-body-small lumo-font-mono lumo-color-glyph',
                    fullWidth && 'flex-1'
                )}
            >
                {url}
            </code>
            <Button
                size="small"
                shape="ghost"
                color="weak"
                type="button"
                className="inline-flex items-center gap-2"
                onClick={handleCopy}
            >
                <LumoIcon name={copied ? 'Check' : 'Copy'} size={16} strokeWidth={1.4} aria-hidden />
                {copied ? c('Action').t`Copied` : c('Action').t`Copy`}
            </Button>
        </div>
    );
};
