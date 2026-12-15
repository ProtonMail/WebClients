import { c } from 'ttag';

import { deleteDomain } from '@proton/account/domains/actions';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import type { PromptProps } from '@proton/components/components/prompt/Prompt';
import Prompt from '@proton/components/components/prompt/Prompt';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_TYPE } from '@proton/shared/lib/interfaces/Domain';
import clsx from '@proton/utils/clsx';

import './DeleteDomainModal.scss';

interface Props extends Omit<PromptProps, 'title' | 'buttons' | 'children'> {
    domain: Domain;
}

const DeleteDomainModal = ({ domain, ...rest }: Props) => {
    const { createNotification } = useNotifications();
    const dispatch = useDispatch();
    const [loading, withLoading] = useLoading();
    const handleError = useErrorHandler();

    const handleConfirmDelete = async () => {
        await dispatch(deleteDomain(domain));
        rest.onClose?.();
        createNotification({ text: c('Success message').t`Domain deleted` });
    };

    const domainName = (
        <strong key="domain" className="text-break">
            {domain.DomainName}
        </strong>
    );

    const isProtonSubdomain = domain.Type === DOMAIN_TYPE.PROTON_SUB;

    return (
        <Prompt
            title={
                isProtonSubdomain
                    ? c('Delete domain prompt').t`Delete subdomain?`
                    : c('Delete domain prompt').t`Delete domain?`
            }
            buttons={[
                <Button
                    color="danger"
                    onClick={() => {
                        withLoading(handleConfirmDelete()).catch(handleError);
                    }}
                    loading={loading}
                >{c('Delete domain prompt').t`Delete`}</Button>,
                <Button onClick={rest.onClose} disabled={loading}>{c('Action').t`Cancel`}</Button>,
            ]}
            {...rest}
            className={clsx(rest.className, isProtonSubdomain && 'delete-subdomain-prompt')}
        >
            {isProtonSubdomain
                ? c('Delete domain prompt')
                      .jt`Please note that if you delete this subdomain ${domainName}, all the addresses associated with it will be disabled.`
                : c('Delete domain prompt')
                      .jt`Please note that if you delete this domain ${domainName}, all the addresses associated with it will be disabled.`}
            <br />
            <br />
            {c('Delete domain prompt').t`Are you sure you want to delete this domain?`}
            {isProtonSubdomain && (
                <Banner className="mt-2" variant={BannerVariants.INFO}>
                    {c('Delete domain prompt').t`It may take some time before you can reclaim this subdomain.`}
                </Banner>
            )}
        </Prompt>
    );
};

export default DeleteDomainModal;
