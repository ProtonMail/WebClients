import type { PASSWORD_MODE } from '../constants';
import type { Address } from '../interfaces/Address';
import type { DelegatedAccessStateEnum, DelegatedAccessTypeEnum } from '../interfaces/DelegatedAccess';
import type { KeyWithRecoverySecret } from '../interfaces/Key';
import type { PasswordPolicies } from '../interfaces/PasswordPolicy';

type RequestUsernamePayload =
    | {
          Email: string;
      }
    | {
          Phone: string;
      };
export const requestUsername = (data: RequestUsernamePayload) => ({
    url: 'core/v4/reset/username',
    method: 'post',
    data,
});
export const validateResetToken = (username: string, token: string) => ({
    url: `core/v4/reset/${username}/${token}`,
    method: 'get',
});

export interface AutoResetTokenPayload {
    Username: string;
    Method: 'email' | 'phone';
}

export interface ResetTokenPayload {
    Username: string;
    Email?: string;
    Phone?: string;
}

export const resetNonPrivateMember = (data: {
    Username: string;
    Token: string;
    PersistentCookies: 0 | 1;
    Ephemeral?: 1;
}) => ({
    url: 'core/v4/member/reset',
    method: 'post',
    data,
});

export interface ResetNonPrivateMemberResponse {
    UID: string;
    LocalID: number;
    Scopes: string[];
}

export const requestLoginResetToken = <T = ResetTokenPayload>(data: T) => ({
    url: 'core/v4/reset',
    method: 'post',
    data,
});

// Login is valid for external accounts
export type RecoveryMethod = 'email' | 'sms' | 'login' | 'mnemonic';
// Admin is only returned once the reset code is verified
export type VerifiedRecoveryMethod = RecoveryMethod | 'admin';
export type AccountType = 'internal' | 'external';

export interface DelegatedAccessSummary {
    DelegatedAccessID: string;
    State: DelegatedAccessStateEnum;
    Types: DelegatedAccessTypeEnum;
    TargetEmail: string;
    CreateTime: number;
}

export interface ExistingSession {
    CreateTime: number;
    LocalizedClientName: string;
}

export interface ValidateResetTokenResponse {
    UserID: string;
    UserKeys: KeyWithRecoverySecret[];
    Addresses: Address[];
    ToMigrate: 0 | 1;
    SupportPgpV6Keys: 0 | 1;
    PasswordPolicies: PasswordPolicies;
    PasswordMode: PASSWORD_MODE;
    DelegatedAccesses: DelegatedAccessSummary[];
    Sessions: ExistingSession[];
    '2FA': {
        Enabled: number;
    };
    Methods?: VerifiedRecoveryMethod[];
}
