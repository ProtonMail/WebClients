import { useCallback, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import { isWindows, textToClipboard } from '@proton/shared/lib/helpers/browser';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { LUMO_CODE_INSTALL_COMMAND_UNIX, LUMO_CODE_INSTALL_COMMAND_WINDOWS } from './lumoApiDocs.config';

import './LumoCodeInstallBar.scss';

type Platform = 'unix' | 'windows';

const COMMANDS: Record<Platform, string> = {
    unix: LUMO_CODE_INSTALL_COMMAND_UNIX,
    windows: LUMO_CODE_INSTALL_COMMAND_WINDOWS,
};

const PLATFORMS: Platform[] = ['unix', 'windows'];

const getPlatformLabel = (platform: Platform) =>
    platform === 'windows' ? c('collider_2025: Label').t`Windows` : c('collider_2025: Label').t`macOS · Linux`;

type TokenKind = 'program' | 'flag' | 'operator' | 'shell' | 'text';

/** Splits a `fetch <url> | <shell>` one-liner into highlighted words. */
const tokenize = (command: string) =>
    command.split(' ').map((word, index, words): { word: string; kind: TokenKind } => {
        if (index === 0) {
            return { word, kind: 'program' };
        }
        if (word === '|') {
            return { word, kind: 'operator' };
        }
        if (words[index - 1] === '|') {
            return { word, kind: 'shell' };
        }
        return { word, kind: word.startsWith('-') ? 'flag' : 'text' };
    });

export const LumoCodeInstallBar = () => {
    const [platform, setPlatform] = useState<Platform>(() => (isWindows() ? 'windows' : 'unix'));
    const [copied, setCopied] = useState(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const command = COMMANDS[platform];

    useEffect(() => () => clearTimeout(timeoutRef.current), []);

    const handleCopy = useCallback(() => {
        textToClipboard(command);
        setCopied(true);
        clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => setCopied(false), 1500);
    }, [command]);

    const copyLabel = copied ? c('Action').t`Copied` : c('Action').t`Copy`;

    return (
        <div className="lumo-code-install-bar flex flex-nowrap items-center gap-4 w-full p-2 border lumo-border">
            <Button
                ref={anchorRef}
                shape="solid"
                color="norm"
                className="shrink-0 inline-flex flex-nowrap items-center gap-2"
                aria-haspopup="menu"
                aria-expanded={isOpen}
                onClick={toggle}
            >
                {getPlatformLabel(platform)}
                <LumoIcon name="ChevronDown" size={16} strokeWidth={1.6} aria-hidden />
            </Button>
            <Dropdown isOpen={isOpen} anchorRef={anchorRef} onClose={close} originalPlacement="bottom-start">
                <DropdownMenu>
                    {PLATFORMS.map((option) => (
                        <DropdownMenuButton
                            key={option}
                            role="menuitemradio"
                            aria-checked={option === platform}
                            className="flex flex-nowrap items-center justify-space-between gap-4 text-left"
                            onClick={() => {
                                close();
                                setPlatform(option);
                                setCopied(false);
                            }}
                        >
                            {getPlatformLabel(option)}
                            {option === platform && <LumoIcon name="Check" size={16} aria-hidden />}
                        </DropdownMenuButton>
                    ))}
                </DropdownMenu>
            </Dropdown>
            <code className="lumo-code-install-bar__command flex-1 min-w-0 lumo-body-small lumo-font-mono lumo-color-glyph">
                {tokenize(command).map(({ word, kind }, index) => (
                    <span key={index} className={`lumo-code-install-bar__${kind}`}>
                        {index > 0 && ' '}
                        {word}
                    </span>
                ))}
            </code>
            <Button
                icon
                size="small"
                shape="ghost"
                color="weak"
                className="shrink-0"
                title={copyLabel}
                aria-label={copyLabel}
                onClick={handleCopy}
            >
                <LumoIcon name={copied ? 'Check' : 'Copy'} size={16} strokeWidth={1.4} aria-hidden />
            </Button>
        </div>
    );
};
