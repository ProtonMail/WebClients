import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import AppLink from '@proton/components/components/link/AppLink';
import SettingsNavGroup from '@proton/components/containers/layout/SettingsNavGroup';
import type { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';

import { LittleShield } from './LittleShield';
import { useSafetyReviewLink } from './SecureAccountButton';
import { getRecoveryScoreRowCta, getRecoveryScoreSetupStatus } from './recoveryScoreState';
import { useRecoveryScore } from './useRecoveryScore';

import './RecoveryScoreBanner.scss';

interface Props {
    variant: SettingsLayoutVariant;
}
const RecoveryScoreRow = ({ variant }: Props) => {
    const { loading, score, maxScore, scoreLabel, showCta, openDetails, detailsModal } = useRecoveryScore();
    const safetyReviewLink = useSafetyReviewLink();

    return (
        <SettingsNavGroup variant={variant}>
            <div className="recovery-score-row-card bg-elevated">
                {detailsModal}
                <div className="recovery-score-row grid items-center gap-2 md:gap-4 p-4">
                    {/* Mouse shortcut to the details: keyboard and screen reader users get the score badge below */}
                    <button
                        type="button"
                        onClick={openDetails}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="rounded-sm inline-flex items-center gap-1 ml-5"
                        disabled={loading}
                    >
                        {loading ? (
                            <SkeletonLoader width="3rem" height="1.5rem" />
                        ) : (
                            <>
                                <LittleShield score={score} toneClass="color-none" />
                                <span className="text-sm text-semibold color-weak">/{maxScore}</span>
                            </>
                        )}
                    </button>

                    <div className="w-full flex flex-column lg:flex-row lg:items-center gap-1 lg:gap-2">
                        <h2 className="m-0 text-rg text-semibold">{c('Recovery score').t`Recoverability`}</h2>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={openDetails}
                                disabled={loading}
                                aria-label={c('Action')
                                    .t`Recovery score ${score} out of ${maxScore}, ${scoreLabel}, view details`}
                                className="recovery-score-row-score-button flex rounded-full"
                            >
                                {loading ? (
                                    <SkeletonLoader width="3rem" height="1.25rem" />
                                ) : (
                                    <span className="rounded-full bg-strong px-2 py-0.5 text-sm text-semibold">
                                        {scoreLabel}
                                    </span>
                                )}
                            </button>
                            {!loading && (
                                <span className="text-sm color-weak">{getRecoveryScoreSetupStatus(score)}</span>
                            )}
                        </div>
                    </div>

                    {showCta &&
                        (loading ? (
                            <SkeletonLoader width="8rem" height="2rem" />
                        ) : (
                            <ButtonLike as={AppLink} {...safetyReviewLink} shape="outline" size="small">
                                {getRecoveryScoreRowCta(score)}
                            </ButtonLike>
                        ))}
                </div>
            </div>
        </SettingsNavGroup>
    );
};

export default RecoveryScoreRow;
