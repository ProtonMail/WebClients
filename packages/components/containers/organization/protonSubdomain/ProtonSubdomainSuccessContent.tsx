import { useContext } from 'react';

import { c } from 'ttag';

import subdomainReadyImg from '@proton/styles/assets/img/illustrations/proton-subdomain-ready.png';

import { ModalContext } from '../../../components/modalTwo/Modal';

interface Props {
    /** The label the admin claimed, without the apex. */
    name: string;
    /** The apex the subdomain was created under. Comes from the API. */
    apex: string;
}

/**
 * Body of the "Your subdomain is ready" state. Both entry points show this unchanged, without a header and inside an
 * `unstyled` `ModalTwoContent`, so the illustration runs edge to edge like `UpsellModal`.
 *
 * This state has no modal title, so its heading carries the id the dialog is labelled by. Without it the dialog
 * is announced with no name at all, because `Modal` always sets `aria-labelledby` while `ModalHeader` only
 * renders the matching heading when it was given a title.
 */
const ProtonSubdomainSuccessContent = ({ name, apex }: Props) => {
    const { id } = useContext(ModalContext);
    const subdomain = <b key="subdomain">{`${name}.${apex}`}</b>;

    return (
        <>
            <img className="w-full" src={subdomainReadyImg} alt="" />
            <div className="mt-6 text-center" style={{ marginInline: 'var(--margin)' }}>
                <h2 id={id} className="mt-0 mb-2 text-2xl text-bold">{c('Title').t`Your subdomain is ready`}</h2>
                <p className="m-0 color-weak">
                    {c('Info')
                        .jt`${subdomain} is yours. Use it to create team addresses. You can connect your own domain later, whenever you're ready.`}
                </p>
            </div>
        </>
    );
};

export default ProtonSubdomainSuccessContent;
