import type { ReactNode } from 'react';

import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';

interface Props {
    icon: ReactNode;
    /** What the count shows, e.g. "5" or "2 users" */
    text: string;
    /** Full meaning of the count, for the tooltip and screen readers */
    label: string;
    disabled?: boolean;
    /** The dropdown content, rendered only while open */
    children: () => ReactNode;
}

/** A count in the Admin roles table. Clicking it lists what it counts in a dropdown. */
const CountDropdown = ({ icon, text, label, disabled, children }: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();

    if (disabled) {
        return (
            <span className="inline-flex flex-nowrap items-center gap-1 text-nowrap color-disabled" title={label}>
                {icon}
                {text === label ? (
                    <span>{text}</span>
                ) : (
                    <>
                        <span aria-hidden="true">{text}</span>
                        <span className="sr-only">{label}</span>
                    </>
                )}
            </span>
        );
    }

    return (
        <>
            <button
                ref={anchorRef}
                type="button"
                className="inline-flex flex-nowrap items-center gap-1 text-nowrap color-norm"
                title={label}
                aria-label={label}
                aria-expanded={isOpen}
                onClick={toggle}
            >
                {icon}
                <span className="text-underline-dashed">{text}</span>
            </button>
            {/* Dynamic size: the users and groups lists load after opening, a measured size would keep the loader's */}
            <Dropdown
                isOpen={isOpen}
                anchorRef={anchorRef}
                onClose={close}
                originalPlacement="bottom-start"
                size={{
                    width: DropdownSizeUnit.Dynamic,
                    height: DropdownSizeUnit.Dynamic,
                    maxWidth: '30em',
                    maxHeight: '18rem',
                }}
            >
                <div className="min-w-custom" style={{ '--min-w-custom': '220px' }}>
                    {isOpen && children()}
                </div>
            </Dropdown>
        </>
    );
};

export default CountDropdown;
