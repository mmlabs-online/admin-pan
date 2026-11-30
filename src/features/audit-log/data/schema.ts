import { z } from 'zod'
import { type components } from '@/api'

// Generated from org-admin-api OpenAPI (R2); never hand-copy these shapes.
export type AuditLogEntry = components['schemas']['AuditLogRead']
export type AuditAction = components['schemas']['AuditAction']
export type AuditTarget = components['schemas']['AuditTarget']
export type ActorKind = components['schemas']['ActorKind']
export type AuditOutcome = components['schemas']['AuditOutcome']

// Used only to validate URL search params. The compile-time guards keep each
// zod enum equal to the generated type.
export const auditActionSchema = z.enum([
  'organization.created',
  'organization.updated',
  'organization.deleted',
  'organization.members_read',
  'organization.invitations_read',
  'organization.invitation_created',
  'organization.invitation_accepted',
  'organization.invitation_revoked',
  'organization.member_removed',
  'user.created',
  'user.disabled',
  'user.enabled',
  'user.display_name_changed',
  'user.session_revoked',
  'user.sessions_revoked',
  'app.created',
  'app.updated',
  'app.deleted',
  'app.registered',
  'app.admin_origins_set',
  'app.joined',
  'app.join_requested',
  'app.join_request_approved',
  'app.join_request_rejected',
  'app.join_request_cancelled',
  'app_credential.issued',
  'app_credential.revoked',
  'deployer_credential.issued',
  'deployer_credential.revoked',
  'app.manifest_synced',
  'entitlement.granted',
  'entitlement.updated',
  'entitlement.revoked',
  'permission.created',
  'permission.updated',
  'permission.deleted',
  'role.created',
  'role.updated',
  'role.deleted',
  'role.permissions_replaced',
  'role_assignment.granted',
  'role_assignment.revoked',
  'email_retention.purged',
  'join_request_retention.purged',
  'usage_events.purged',
  'audit_log.purged',
  'audit_log.exported',
  'auth.login_succeeded',
  'auth.login_failed',
  'auth.logged_out',
  'auth.logged_out_all',
  'device_session.reuse_revoked',
  'auth.password_reset_completed',
  'bug_report.created',
  'bug_report.attachment_added',
  'bug_report.marked_done',
  'bug_report.reopened',
  'bug_report.note_updated',
  'auth.email_verified',
  'release.deleted',
  'release.created',
  'release.updated',
  'release.deployment_reported',
  'usage_metric.created',
  'usage_metric.updated',
  'usage_metric.archived',
  'usage_metric.restored',
  'usage_limit_override.set',
  'usage_limit_override.updated',
  'usage_limit_override.removed',
  'usage.read',
  'usage.consumed',
  'token.super_admin_org_issued',
  'usage.settled',
  'usage.refunded',
])
export const auditTargetSchema = z.enum([
  'organization',
  'user',
  'app',
  'permission',
  'role',
  'role_assignment',
  'device_session',
  'invitation',
  'app_credential',
  'deployer_credential',
  'join_request',
  'entitlement',
  'bug_report',
  'release',
  'usage_metric',
  'usage_limit_override',
])
export const actorKindSchema = z.enum(['user', 'system', 'anonymous'])
export const auditOutcomeSchema = z.enum(['success', 'failure', 'denied'])

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never
const _guards: [
  Same<AuditAction, z.infer<typeof auditActionSchema>>,
  Same<AuditTarget, z.infer<typeof auditTargetSchema>>,
  Same<ActorKind, z.infer<typeof actorKindSchema>>,
  Same<AuditOutcome, z.infer<typeof auditOutcomeSchema>>,
] = [true, true, true, true]
void _guards
