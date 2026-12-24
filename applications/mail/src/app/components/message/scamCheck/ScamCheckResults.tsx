import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import { IcLightbulb } from '@proton/icons/icons/IcLightbulb';
import { IcShieldExclamationFilled } from '@proton/icons/icons/IcShieldExclamationFilled';

import { getVerdictArticle, getVerdictSign } from './scamCheckSigns';
import type { ScamCheckResult } from './scamCheckTypes';

interface Props {
    result: ScamCheckResult;
}

const ScamCheckResults = ({ result }: Props) => {
    const article = getVerdictArticle(result.verdict);

    return (
        <>
            <p className="mt-0 mb-3 text-lg text-bold" data-testid="scam-check:verdict" data-verdict={result.verdict}>
                {getVerdictSign(result.verdict).heading}
            </p>
            <ul className="mt-0 mb-3 pl-4">
                {result.reasons.map(({ reason, quote }) => {
                    return (
                        <li key={`${reason}\n${quote}`} className="mb-2" data-testid="scam-check:reason">
                            {reason}
                            {quote.trim() && (
                                <>
                                    {' '}
                                    <span className="color-weak text-sm">
                                        <em>“{quote}”</em>
                                    </span>
                                </>
                            )}
                        </li>
                    );
                })}
            </ul>
            {result.injectionAttempt && (
                <p className="mt-0 mb-3 text-sm flex flex-nowrap gap-2">
                    <IcShieldExclamationFilled className="color-danger shrink-0" />
                    <span>
                        {c('Lumo safety check')
                            .t`This email has hidden instructions aimed at AI tools. That is a common phishing trick.`}
                    </span>
                </p>
            )}
            <div className="mb-3 p-3 rounded-lg bg-weak flex flex-nowrap gap-3 items-center">
                <IcLightbulb size={5} className="shrink-0 color-primary" />
                <p className="m-0">
                    <Href href={article.url} data-testid="scam-check:verdict-article">
                        {article.text}
                    </Href>
                </p>
            </div>
            <p className="m-0 color-weak text-sm">
                {c('Lumo safety check').t`This check can be wrong. Never take it as proof that an email is safe.`}
            </p>
        </>
    );
};

export default ScamCheckResults;
