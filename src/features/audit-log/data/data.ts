import {
  type ActorKind,
  type AuditAction,
  type AuditOutcome,
  type AuditTarget,
} from './schema'

/** org-admin-api `app_key` pattern (rbac/models.py:33). */
export const APP_KEY_PATTERN = /^[a-z][a-z0-9-]{1,31}$/

type Tone = 'neutral' | 'success' | 'danger' | 'info' | 'warning'

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-neutral-300/40 border-neutral-300',
  success:
    'bg-teal-100/30 text-teal-900 dark:text-teal-200 border-teal-200 dark:border-teal-800',
  danger:
    'bg-destructive/10 dark:bg-destructive/50 text-red-800 dark:text-primary border-destructive/10',
  info: 'bg-sky-200/40 text-sky-900 dark:text-sky-100 border-sky-300 dark:border-sky-800',
  warning:
    'bg-amber-100/40 text-amber-900 dark:text-amber-100 border-amber-300 dark:border-amber-800',
}

// Typed Records: TypeScript fails when the API adds an enum value.
const actionTones: Record<AuditAction, Tone> = {
  'organization.created': 'success',
  'organization.updated': 'info',
  'organization.deleted': 'danger',
  'organization.members_read': 'neutral',
  'organization.invitations_read': 'neutral',
  'organization.invitation_created': 'info',
  'organization.invitation_accepted': 'success',
  'organization.invitation_revoked': 'warning',
  'organization.member_removed': 'warning',
  'user.created': 'success',
  'user.disabled': 'danger',
  'user.enabled': 'success',
  'user.display_name_changed': 'info',
  'user.session_revoked': 'warning',
  'user.sessions_revoked': 'warning',
  'app.created': 'success',
  'app.updated': 'info',
  'app.deleted': 'danger',
  'app.registered': 'success',
  'app.admin_origins_set': 'info',
  'app.joined': 'success',
  'app.join_requested': 'info',
  'app.join_request_approved': 'success',
  'app.join_request_rejected': 'warning',
  'app.join_request_cancelled': 'neutral',
  'app_credential.issued': 'success',
  'app_credential.revoked': 'warning',
  'deployer_credential.issued': 'success',
  'deployer_credential.revoked': 'warning',
  'app.manifest_synced': 'info',
  'entitlement.granted': 'success',
  'entitlement.updated': 'info',
  'entitlement.revoked': 'warning',
  'permission.created': 'success',
  'permission.updated': 'info',
  'permission.deleted': 'danger',
  'role.created': 'success',
  'role.updated': 'info',
  'role.deleted': 'danger',
  'role.permissions_replaced': 'info',
  'role_assignment.granted': 'info',
  'role_assignment.revoked': 'warning',
  'email_retention.purged': 'warning',
  'join_request_retention.purged': 'warning',
  'usage_events.purged': 'warning',
  'audit_log.purged': 'warning',
  'audit_log.exported': 'info',
  'auth.login_succeeded': 'neutral',
  'auth.login_failed': 'warning',
  'auth.logged_out': 'neutral',
  'auth.logged_out_all': 'neutral',
  'device_session.reuse_revoked': 'danger',
  'auth.password_reset_completed': 'info',
  'bug_report.created': 'info',
  'bug_report.attachment_added': 'info',
  'bug_report.marked_done': 'success',
  'bug_report.reopened': 'warning',
  'bug_report.note_updated': 'info',
  'auth.email_verified': 'success',
  'release.deleted': 'danger',
  'release.created': 'success',
  'release.updated': 'info',
  'release.deployment_reported': 'info',
  'usage_metric.created': 'success',
  'usage_metric.updated': 'info',
  'usage_metric.archived': 'warning',
  'usage_metric.restored': 'success',
  'usage_limit_override.set': 'success',
  'usage_limit_override.updated': 'info',
  'usage_limit_override.removed': 'warning',
  'usage.read': 'neutral',
  'usage.consumed': 'neutral',
  'token.super_admin_org_issued': 'warning',
  'usage.settled': 'neutral',
  'usage.refunded': 'neutral',
  'app_credential.introspected': 'neutral',
  'attachment_sweep.started': 'info',
  'attachment_sweep.finished': 'info',
  'bug_report_attachments.purged': 'warning',
  'bug_reports.purged': 'warning',
}

const outcomeTones: Record<AuditOutcome, Tone> = {
  success: 'success',
  failure: 'warning',
  denied: 'danger',
}

const isAction = (a: string): a is AuditAction => a in actionTones

/** Responses carry plain strings, so unknown values fall back to neutral. */
export function actionBadgeClass(action: string): string {
  return toneClasses[isAction(action) ? actionTones[action] : 'neutral']
}

export function outcomeBadgeClass(outcome: AuditOutcome): string {
  return toneClasses[outcomeTones[outcome]]
}

export const targetLabels: Record<AuditTarget, string> = {
  organization: 'Organization',
  user: 'User',
  app: 'App',
  permission: 'Permission',
  role: 'Role',
  role_assignment: 'Role assignment',
  device_session: 'Device session',
  invitation: 'Invitation',
  app_credential: 'App credential',
  deployer_credential: 'Deployer credential',
  join_request: 'Join request',
  entitlement: 'Entitlement',
  bug_report: 'Bug report',
  release: 'Release',
  usage_metric: 'Usage metric',
  usage_limit_override: 'Usage limit override',
}

export const actorKindLabels: Record<ActorKind, string> = {
  user: 'User',
  system: 'System',
  anonymous: 'Anonymous',
}

export const outcomeLabels: Record<AuditOutcome, string> = {
  success: 'Success',
  failure: 'Failure',
  denied: 'Denied',
}

const toOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ label: labels[value], value }))

export const actionOptions = (Object.keys(actionTones) as AuditAction[]).map(
  (value) => ({ label: value, value })
)
export const targetTypeOptions = toOptions(targetLabels)
export const actorKindOptions = toOptions(actorKindLabels)
export const outcomeOptions = toOptions(outcomeLabels)
