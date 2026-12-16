import type { ReactNode, TransitionEvent } from 'react';
import { useEffect, useRef } from 'react';

import { Collapsible } from '@proton/atoms/Collapsible/Collapsible';
import { CollapsibleContent } from '@proton/atoms/Collapsible/CollapsibleContent';
import { CollapsibleHeader } from '@proton/atoms/Collapsible/CollapsibleHeader';
import { CollapsibleHeaderIconButton } from '@proton/atoms/Collapsible/CollapsibleHeaderIconButton';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';

import './GatewayFormSection.scss';

interface Props {
    title: string;
    summary: string;
    summaryWhileOpen?: boolean;
    open: boolean;
    onToggle: () => void;
    reveal?: number;
    children: ReactNode;
}

export const GatewayFormSection = ({ title, summary, summaryWhileOpen, open, onToggle, reveal, children }: Props) => {
    const contentRef = useRef<HTMLDivElement>(null);
    const wasOpen = useRef(open);
    const revealWhenOpened = useRef(false);

    const bringIntoView = () => {
        const section = contentRef.current?.closest('section');

        if (!section) {
            return;
        }

        section.tabIndex = -1;
        section.addEventListener('blur', () => section.removeAttribute('tabindex'), { once: true });
        section.focus({ preventScroll: true });
        section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    useEffect(() => {
        if (reveal) {
            if (wasOpen.current) {
                bringIntoView();
            } else {
                revealWhenOpened.current = true;
            }
        }
    }, [reveal]);

    useEffect(() => {
        wasOpen.current = open;
    }, [open]);

    const handleTransitionEnd = (event: TransitionEvent) => {
        if (event.propertyName === 'grid-template-rows' && open && revealWhenOpened.current) {
            revealWhenOpened.current = false;
            bringIntoView();
        }
    };

    return (
        <Collapsible
            as="section"
            externallyControlled
            expandByDefault={open}
            onToggle={onToggle}
            onTransitionEnd={handleTransitionEnd}
            className="gateway-form-section rounded-lg bg-norm overflow-hidden"
        >
            <CollapsibleHeader
                className="px-4 py-3"
                suffix={
                    <CollapsibleHeaderIconButton>
                        <IcChevronDown />
                    </CollapsibleHeaderIconButton>
                }
            >
                <span className="flex flex-nowrap items-baseline gap-2 min-w-0">
                    <span className="text-semibold">{title}</span>
                    {(summaryWhileOpen || !open) && (
                        <span className="color-weak text-sm text-ellipsis">· {summary}</span>
                    )}
                </span>
            </CollapsibleHeader>
            <CollapsibleContent animated>
                <div ref={contentRef} className="px-4 pb-4">
                    {children}
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
};
