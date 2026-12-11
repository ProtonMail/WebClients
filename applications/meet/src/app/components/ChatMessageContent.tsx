import { type MouseEvent, useState } from 'react';

import { c } from 'ttag';

import { getHostname } from '@proton/components/helpers/url';
import type { MeetChatAttachment } from '@proton/meet/types/types';
import { PROTON_DOMAINS } from '@proton/shared/lib/constants';
import { isSubDomain } from '@proton/shared/lib/helpers/url';
import clsx from '@proton/utils/clsx';

import { ChatAttachment } from './ChatAttachment/ChatAttachment';
import { MessageSegments } from './MessageSegments/MessageSegments';
import { OpenLinkModal } from './OpenLinkModal/OpenLinkModal';

// Simple URL regex - matches http:// or https:// followed by non-whitespace characters
const URL_REGEX = /https:\/\/[^\s<]+[^<.,:;"')\]\s]/g;

const validateUrl = (url: string) => {
    try {
        const parsedUrl = new URL(url);

        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
            return { valid: false, url };
        }

        return { valid: true, url: parsedUrl.href };
    } catch {
        return { valid: false, url };
    }
};

interface LinkifiedTextProps {
    text: string;
    onLinkClick: (url: string) => void;
}

const LinkifiedText = ({ text, onLinkClick }: LinkifiedTextProps) => {
    const parts = text.split(URL_REGEX);
    const matches = text.match(URL_REGEX) || [];

    return (
        <>
            {parts.map((part, i) => {
                if (i === parts.length - 1) {
                    return part;
                }

                const url = matches[i];
                const { valid, url: validatedUrl } = validateUrl(url);

                if (!valid || !validatedUrl) {
                    return (
                        <span key={`part-${i}`}>
                            {part}
                            {c('Error').t`Link removed`}
                        </span>
                    );
                }

                const isProtonUrl = PROTON_DOMAINS.some((domain) => isSubDomain(getHostname(validatedUrl), domain));
                // A left or middle click asks before opening another site; right click keeps the browser's link menu.
                const confirmOpen = isProtonUrl
                    ? undefined
                    : (event: MouseEvent<HTMLAnchorElement>) => {
                          if (event.button > 1) {
                              return;
                          }
                          event.preventDefault();
                          onLinkClick(validatedUrl);
                      };

                return (
                    <span key={`part-${i}`}>
                        {part}
                        <a
                            href={validatedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={clsx('link link-focus align-baseline text-left', !isProtonUrl && 'inline-block')}
                            onClick={confirmOpen}
                            onAuxClick={confirmOpen}
                        >
                            {validatedUrl}
                            {isProtonUrl && <span className="sr-only">{c('Accessibility').t`(opens in new tab)`}</span>}
                        </a>
                    </span>
                );
            })}
        </>
    );
};

interface ChatMessageContentProps {
    message: string;
    attachment?: MeetChatAttachment;
}

export const ChatMessageContent = ({ message, attachment }: ChatMessageContentProps) => {
    const [currentLink, setCurrentLink] = useState<string | null>(null);

    return (
        <>
            <MessageSegments
                message={message}
                renderText={(text) => <LinkifiedText text={text} onLinkClick={setCurrentLink} />}
            />
            {attachment && <ChatAttachment url={attachment.url} />}
            {!!currentLink && <OpenLinkModal link={currentLink} onClose={() => setCurrentLink(null)} />}
        </>
    );
};
