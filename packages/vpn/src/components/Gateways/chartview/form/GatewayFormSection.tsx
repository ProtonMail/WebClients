import type { ReactNode } from 'react';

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
    children: ReactNode;
}

export const GatewayFormSection = ({ title, summary, summaryWhileOpen, open, onToggle, children }: Props) => (
    <Collapsible
        as="section"
        externallyControlled
        expandByDefault={open}
        onToggle={onToggle}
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
                {(summaryWhileOpen || !open) && <span className="color-weak text-sm text-ellipsis">· {summary}</span>}
            </span>
        </CollapsibleHeader>
        <CollapsibleContent animated>
            <div className="px-4 pb-4">{children}</div>
        </CollapsibleContent>
    </Collapsible>
);
