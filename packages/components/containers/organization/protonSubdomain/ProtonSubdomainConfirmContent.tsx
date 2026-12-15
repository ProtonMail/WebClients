import { c } from 'ttag';

interface Props {
    /** The label the admin typed, without the apex. */
    name: string;
    /** The apex the subdomain is created under. Comes from the API. */
    apex: string;
}

/**
 * The read-back of the address the organization is about to commit to. Body only: both entry points show the same
 * content and differ in their footers.
 */
const ProtonSubdomainConfirmContent = ({ name, apex }: Props) => {
    return (
        <>
            <p className="mt-0 mb-4">{c('Info').t`Your team's email addresses will end in:`}</p>
            <p
                className="my-0 p-6 rounded border border-primary text-center text-lg text-break-all"
                style={{ backgroundColor: 'var(--interaction-norm-minor-2)' }}
            >
                <span>@</span>
                <span className="text-bold color-primary">{name}</span>
                <span>.{apex}</span>
            </p>
            <p className="mt-4 mb-0 text-semibold">{c('Info').t`This name can't be changed later.`}</p>
        </>
    );
};

export default ProtonSubdomainConfirmContent;
