import { c } from 'ttag';

import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';

import { InputField as InputFieldTwo } from '../../../components/v2/field/InputField';

interface Props {
    /** Unique per entry point, because both shells can be mounted in the same document. */
    id: string;
    /** The apex the subdomain is created under. Comes from the API. */
    apex: string;
    name: string;
    onName: (value: string) => void;
    /** Inline message under the field, replacing the format hint while it is set. */
    nameError?: string;
    /**
     * Locked while the availability request is in flight, so its answer cannot land on a name since retyped.
     * Read-only rather than disabled: a disabled input loses focus to `<body>` and never gets it back.
     */
    locked?: boolean;
    /** Extra classes for the lead-in, so each entry point keeps its own typography. */
    introClassName?: string;
}

/** Body of the "Create your Proton subdomain" state: the lead-in, the name field and the warning that the name is permanent. */
const ProtonSubdomainCreateContent = ({ id, apex, name, onName, nameError, locked, introClassName }: Props) => {
    return (
        <>
            <p className={introClassName}>
                {
                    // translator: ${apex} is the Proton subdomain apex, e.g. "onproton.me"
                    c('Info')
                        .t`Your email addresses will end in @yoursubdomain.${apex}. Enter a unique name for your organization below.`
                }
            </p>
            <InputFieldTwo
                id={id}
                label={c('Label').t`Subdomain name`}
                placeholder={c('Placeholder').t`your-organization`}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                maxLength={63}
                readOnly={locked}
                value={name}
                onValue={onName}
                error={nameError}
                assistiveText={c('Info').t`Use letters, numbers, and hyphens only.`}
                suffix={<span className="color-hint text-no-wrap">.{apex}</span>}
            />
            {/*
             * The field renders the error inside its `aria-describedby` container, which is announced on focus
             * but not when it changes. The admin never leaves the field between submitting and being refused, so
             * the message needs a live region of its own to be heard at all.
             */}
            <span className="sr-only" role="alert">
                {nameError}
            </span>
            <div className="flex flex-nowrap items-center gap-2 mt-6 color-weak">
                <IcInfoCircle className="shrink-0" />
                <span>{c('Info').t`Subdomains can't be changed after creation.`}</span>
            </div>
        </>
    );
};

export default ProtonSubdomainCreateContent;
