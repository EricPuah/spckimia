import {
  COMPANY_EMAIL_DOMAIN,
  EMAIL_REGEX,
  normalizeEmail,
  OWNER_ADMIN_EMAIL,
  type AuthorizedUser,
  type AuthorizedUserRole,
  type AuthorizedUserStatus,
} from '../types/logistics';

export type AuthorizationState =
  | 'checking'
  | 'unauthenticated'
  | 'unverified_email'
  | 'authorized'
  | 'unauthorized';

export interface AuthorizationResolution {
  status: AuthorizationState;
  role: AuthorizedUserRole | null;
  isOwner: boolean;
  normalizedEmail: string;
}

export function isValidEmailAddress(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length >= 5 && normalized.length <= 120 && EMAIL_REGEX.test(normalized);
}

export function isOwnerAdminEmail(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== '' && normalized === normalizeEmail(OWNER_ADMIN_EMAIL);
}

export function isCompanyDomainEmail(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  return isValidEmailAddress(normalized) && normalized.endsWith(`@${COMPANY_EMAIL_DOMAIN}`);
}

export function validateTeamMemberPassword(password: string): {
  valid: boolean;
  reason?: string;
} {
  if (!password || password.length < 8) {
    return {
      valid: false,
      reason: 'Password must be at least 8 characters with uppercase, lowercase, and a number.',
    };
  }
  if (password.length > 128) {
    return {
      valid: false,
      reason: 'Password must be 128 characters or fewer.',
    };
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      reason: 'Password must include at least one uppercase letter, one lowercase letter, and one number.',
    };
  }
  return { valid: true };
}

export function resolveUserAuthorization(params: {
  authReady: boolean;
  hasUser: boolean;
  email?: string | null;
  emailVerified?: boolean;
  allowlistRecord?: AuthorizedUser | null;
  recordLoaded: boolean;
}): AuthorizationResolution {
  const normalizedEmail = normalizeEmail(params.email);

  if (!params.authReady) {
    return {
      status: 'checking',
      role: null,
      isOwner: false,
      normalizedEmail,
    };
  }

  if (!params.hasUser || !normalizedEmail) {
    return {
      status: 'unauthenticated',
      role: null,
      isOwner: false,
      normalizedEmail,
    };
  }

  if (!params.emailVerified) {
    return {
      status: 'unverified_email',
      role: null,
      isOwner: isOwnerAdminEmail(normalizedEmail),
      normalizedEmail,
    };
  }

  if (isOwnerAdminEmail(normalizedEmail)) {
    return {
      status: 'authorized',
      role: 'admin',
      isOwner: true,
      normalizedEmail,
    };
  }

  if (!params.recordLoaded) {
    return {
      status: 'checking',
      role: null,
      isOwner: false,
      normalizedEmail,
    };
  }

  if (
    params.allowlistRecord &&
    normalizeEmail(params.allowlistRecord.email) === normalizedEmail &&
    params.allowlistRecord.status === 'active' &&
    (!params.allowlistRecord.workspaceId || params.allowlistRecord.workspaceId === 'shared_fleet')
  ) {
    return {
      status: 'authorized',
      role: params.allowlistRecord.role === 'admin' ? 'admin' : 'dispatcher',
      isOwner: false,
      normalizedEmail,
    };
  }

  return {
    status: 'unauthorized',
    role: null,
    isOwner: false,
    normalizedEmail,
  };
}

export function canModifyAuthorizedUser(params: {
  actorEmail?: string | null;
  actorRole: AuthorizedUserRole | null;
  targetEmail: string;
  action: 'create' | 'update_role' | 'toggle_status' | 'delete';
  nextStatus?: AuthorizedUserStatus;
  nextRole?: AuthorizedUserRole;
}): { allowed: boolean; reason?: string } {
  const actor = normalizeEmail(params.actorEmail);
  const target = normalizeEmail(params.targetEmail);

  if (!isOwnerAdminEmail(actor)) {
    return {
      allowed: false,
      reason: 'Only the primary account owner can manage team access.',
    };
  }

  if (!isValidEmailAddress(target)) {
    return { allowed: false, reason: 'Enter a valid email address.' };
  }

  if (isOwnerAdminEmail(target)) {
    if (params.action === 'delete') {
      return { allowed: false, reason: 'The primary owner account cannot be deleted.' };
    }
    if (params.action === 'toggle_status' && params.nextStatus === 'revoked') {
      return { allowed: false, reason: 'The primary owner account cannot be revoked.' };
    }
    if (params.action === 'update_role' && params.nextRole === 'dispatcher') {
      return { allowed: false, reason: 'The primary owner account must remain an admin.' };
    }
  }

  return { allowed: true };
}
