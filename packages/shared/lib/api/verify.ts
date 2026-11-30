export const postVerifySend = (data: {
    Type: 'recovery_email' | 'external_email';
    /* required if type is external_email, optional & not used if type is recovery_email */
    Destination?: string;
}) => ({
    url: 'core/v4/verify/send',
    method: 'post',
    data,
});

export const postVerifyValidate = (data: { JWT: string }) => ({
    url: 'core/v4/verify/validate',
    method: 'post',
    data,
});

export const postVerifyUnvalidate = (data: { JWT: string }) => ({
    url: 'core/v4/verify/validate',
    method: 'delete',
    data,
});

export const postVerifyEmail = () => ({
    url: 'core/v4/verify/email',
    method: 'post',
});

export const postVerifyPhone = () => ({
    url: 'core/v4/verify/phone',
    method: 'post',
});

export const reauthByEmailVerification = () => ({
    url: 'core/v4/verify/reauth/email',
    method: 'POST',
});

export const reauthBySmsVerification = () => ({
    url: 'core/v4/verify/reauth/phone',
    method: 'POST',
});

// 200 once approved, otherwise SESSION_VERIFICATION_PENDING or SESSION_VERIFICATION_EXPIRED
export const getSessionVerificationStatus = (uid: string) => ({
    url: `account/v1/session-verifications/${uid}/status`,
    method: 'get',
});

export const getSessionVerifications = () => ({
    url: 'account/v1/session-verifications',
    method: 'get',
});

export const approveSessionVerification = (uid: string) => ({
    url: `account/v1/session-verifications/${uid}/approve`,
    method: 'post',
});

export const denySessionVerification = (uid: string) => ({
    url: `account/v1/session-verifications/${uid}/deny`,
    method: 'post',
});
