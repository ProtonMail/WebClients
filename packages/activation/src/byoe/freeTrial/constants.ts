/**
 * Length of the free trial in days, as the backend computes it for `TrialType::MailImport`
 * (`MAIL_IMPORT_TRIAL_PERIOD_IN_DAYS` in Slim-API). The activation returns the real end date,
 * so this is only for the copy shown before the trial starts.
 */
export const BYOE_FREE_TRIAL_DAYS = 30;
