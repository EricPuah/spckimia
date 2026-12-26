import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canModifyAuthorizedUser,
  isCompanyDomainEmail,
  isOwnerAdminEmail,
  isValidEmailAddress,
  resolveUserAuthorization,
  validateTeamMemberPassword,
} from './accessControl';
import { OWNER_ADMIN_EMAIL, type AuthorizedUser } from '../types/logistics';

const sampleDispatcherRecord: AuthorizedUser = {
  id: 'planner@vanguard.my',
  ownerId: 'uid_owner',
  workspaceId: 'shared_fleet',
  email: 'planner@vanguard.my',
  displayName: 'Aina',
  role: 'dispatcher',
  status: 'active',
  addedBy: OWNER_ADMIN_EMAIL,
  notes: 'Senai dispatch desk',
};

test('isValidEmailAddress enforces lowercase/standard email format and length', () => {
  assert.equal(isValidEmailAddress('  Planner@Vanguard.my  '), true);
  assert.equal(isValidEmailAddress('invalid-email'), false);
  assert.equal(isValidEmailAddress('a@b'), false);
});

test('isOwnerAdminEmail and isCompanyDomainEmail match expected accounts case-insensitively', () => {
  assert.equal(isOwnerAdminEmail('EricPuah926@gmail.com'), true);
  assert.equal(isOwnerAdminEmail('someoneelse@gmail.com'), false);
  assert.equal(isCompanyDomainEmail('Ops.Lead@SpcKimiaHab.COM'), true);
  assert.equal(isCompanyDomainEmail('driver@gmail.com'), false);
});

test('resolveUserAuthorization grants owner immediate admin access when email is verified', () => {
  const res = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'EricPuah926@gmail.com',
    emailVerified: true,
    allowlistRecord: null,
    recordLoaded: false,
  });
  assert.equal(res.status, 'authorized');
  assert.equal(res.role, 'admin');
  assert.equal(res.isOwner, true);
});

test('resolveUserAuthorization denies unverified emails even if owner email', () => {
  const res = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: OWNER_ADMIN_EMAIL,
    emailVerified: false,
    allowlistRecord: null,
    recordLoaded: true,
  });
  assert.equal(res.status, 'unverified_email');
  assert.equal(res.role, null);
});

test('resolveUserAuthorization blocks uninvited @spckimiahab.com accounts and requires explicit allowlist record', () => {
  const uninvitedStaff = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'planner@spckimiahab.com',
    emailVerified: true,
    allowlistRecord: null,
    recordLoaded: true,
  });
  assert.equal(uninvitedStaff.status, 'unauthorized');
  assert.equal(uninvitedStaff.role, null);

  const promotedStaffRes = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'manager@spckimiahab.com',
    emailVerified: true,
    allowlistRecord: {
      ...sampleDispatcherRecord,
      id: 'manager@spckimiahab.com',
      email: 'manager@spckimiahab.com',
      role: 'admin',
      status: 'active',
    },
    recordLoaded: true,
  });
  assert.equal(promotedStaffRes.status, 'authorized');
  assert.equal(promotedStaffRes.role, 'admin');

  const revokedStaffRes = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'former@spckimiahab.com',
    emailVerified: true,
    allowlistRecord: {
      ...sampleDispatcherRecord,
      id: 'former@spckimiahab.com',
      email: 'former@spckimiahab.com',
      status: 'revoked',
    },
    recordLoaded: true,
  });
  assert.equal(revokedStaffRes.status, 'unauthorized');
});

test('resolveUserAuthorization allows active allowlisted dispatcher and blocks missing/revoked/wrong-workspace accounts', () => {
  const activeRes = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'Planner@vanguard.my',
    emailVerified: true,
    allowlistRecord: sampleDispatcherRecord,
    recordLoaded: true,
  });
  assert.equal(activeRes.status, 'authorized');
  assert.equal(activeRes.role, 'dispatcher');
  assert.equal(activeRes.isOwner, false);

  const revokedRes = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'planner@vanguard.my',
    emailVerified: true,
    allowlistRecord: { ...sampleDispatcherRecord, status: 'revoked' },
    recordLoaded: true,
  });
  assert.equal(revokedRes.status, 'unauthorized');
  assert.equal(revokedRes.role, null);

  const wrongWorkspaceRes = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'planner@vanguard.my',
    emailVerified: true,
    allowlistRecord: { ...sampleDispatcherRecord, workspaceId: 'other_ws' },
    recordLoaded: true,
  });
  assert.equal(wrongWorkspaceRes.status, 'unauthorized');

  const unknownRes = resolveUserAuthorization({
    authReady: true,
    hasUser: true,
    email: 'stranger@gmail.com',
    emailVerified: true,
    allowlistRecord: null,
    recordLoaded: true,
  });
  assert.equal(unknownRes.status, 'unauthorized');
});

test('canModifyAuthorizedUser restricts team management exclusively to primary owner and protects owner record', () => {
  const nonOwnerAdminCreate = canModifyAuthorizedUser({
    actorEmail: 'otheradmin@vanguard.my',
    actorRole: 'admin',
    targetEmail: 'newstaff@vanguard.my',
    action: 'create',
    nextRole: 'dispatcher',
    nextStatus: 'active',
  });
  assert.equal(nonOwnerAdminCreate.allowed, false);

  const nonOwnerAdminDelete = canModifyAuthorizedUser({
    actorEmail: 'otheradmin@vanguard.my',
    actorRole: 'admin',
    targetEmail: OWNER_ADMIN_EMAIL,
    action: 'delete',
  });
  assert.equal(nonOwnerAdminDelete.allowed, false);

  const ownerRevoke = canModifyAuthorizedUser({
    actorEmail: OWNER_ADMIN_EMAIL,
    actorRole: 'admin',
    targetEmail: OWNER_ADMIN_EMAIL,
    action: 'toggle_status',
    nextStatus: 'revoked',
  });
  assert.equal(ownerRevoke.allowed, false);

  const dispatcherWrite = canModifyAuthorizedUser({
    actorEmail: 'planner@vanguard.my',
    actorRole: 'dispatcher',
    targetEmail: 'new@vanguard.my',
    action: 'create',
  });
  assert.equal(dispatcherWrite.allowed, false);

  const validGrant = canModifyAuthorizedUser({
    actorEmail: OWNER_ADMIN_EMAIL,
    actorRole: 'admin',
    targetEmail: 'ops2@vanguard.my',
    action: 'create',
    nextRole: 'dispatcher',
    nextStatus: 'active',
  });
  assert.equal(validGrant.allowed, true);
});

test('validateTeamMemberPassword enforces strong credential rules', () => {
  assert.equal(validateTeamMemberPassword('').valid, false);
  assert.equal(validateTeamMemberPassword('short1A').valid, false);
  assert.equal(validateTeamMemberPassword('lowercaseonly1').valid, false);
  assert.equal(validateTeamMemberPassword('UPPERCASEONLY1').valid, false);
  assert.equal(validateTeamMemberPassword('NoNumbersHere').valid, false);
  assert.equal(validateTeamMemberPassword('FleetOps2026!').valid, true);
});
