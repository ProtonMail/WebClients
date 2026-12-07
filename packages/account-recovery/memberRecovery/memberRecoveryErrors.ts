import { c } from 'ttag';

export class MemberResetNotAvailableError extends Error {
    name = 'MemberResetNotAvailableError';

    readonly trace = false;

    constructor(cause: unknown) {
        super(c('Error').t`Your organization manages your password. Contact your administrator to reset it.`, {
            cause,
        });
    }
}

export class MemberDeviceRejectedError extends Error {
    name = 'MemberDeviceRejectedError';

    readonly trace = false;

    constructor(cause: unknown) {
        super(c('Error').t`An administrator denied the password reset`, { cause });
    }
}
