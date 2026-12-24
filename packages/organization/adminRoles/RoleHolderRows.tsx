import type { ReactNode } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { IcCross } from '@proton/icons/icons/IcCross';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { getInitials } from '@proton/shared/lib/helpers/string';

// Square icons as in the prototype: initials on grey for people, the users icon on the primary tint for groups
const iconStyle = { width: '2rem', height: '2rem' };

export const GroupIcon = () => (
    <span
        className="flex items-center justify-center shrink-0 rounded"
        style={{ ...iconStyle, background: 'var(--primary-minor-2)', color: 'var(--primary)' }}
        aria-hidden="true"
    >
        <IcUsers />
    </span>
);

export const TabLoader = () => (
    <div className="flex justify-center py-8">
        <CircleLoader size="medium" />
    </div>
);

/** A person in a list of role holders: initials, name and email, and an optional action at the end. */
export const Person = ({
    name,
    email,
    action,
}: {
    name: string | null | undefined;
    email: string | null;
    action?: ReactNode;
}) => {
    const label = name || email || '';
    return (
        <li className="flex flex-nowrap items-center gap-3">
            <span
                className="flex items-center justify-center shrink-0 rounded text-sm"
                style={{ ...iconStyle, background: 'var(--background-strong)' }}
                aria-hidden="true"
            >
                {getInitials(label)}
            </span>
            <div className="flex-1 min-w-0">
                <div className="text-ellipsis" title={label}>
                    {label}
                </div>
                {name && email && (
                    <div className="text-sm color-weak text-ellipsis" title={email}>
                        {email}
                    </div>
                )}
            </div>
            {action}
        </li>
    );
};

// Same strings, variable names included, as existing ones in their context, so they share one translation
export const getMemberCount = (memberCount: number) =>
    c('Info').ngettext(msgid`${memberCount} member`, `${memberCount} members`, memberCount);

const getRemoveLabel = (name: string) => c('Action').t`Remove ${name}`;

/** The ✕ of a role holder. Disabled, it says why in its title. */
export const RemoveButton = ({ name, title, onClick }: { name: string; title?: string; onClick?: () => void }) => {
    const label = title ?? getRemoveLabel(name);
    return (
        <Button
            icon
            shape="ghost"
            color="weak"
            size="small"
            className="shrink-0"
            title={label}
            aria-label={label}
            disabled={!onClick}
            style={onClick ? undefined : { opacity: 0.35 }}
            onClick={onClick}
        >
            <IcCross />
        </Button>
    );
};

/** The label above an invite field, styled as the label of a form field. */
export const InviteLabel = ({ htmlFor, children }: { htmlFor: string; children: ReactNode }) => (
    <label
        htmlFor={htmlFor}
        className="field-two-label-container flex justify-space-between flex-nowrap items-end gap-2"
    >
        <span className="field-two-label">{children}</span>
    </label>
);
