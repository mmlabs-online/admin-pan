import { describe, expect, it } from 'vitest'
import raw from '@/api/openapi.json?raw'

type Param = { name: string; in: string; required?: boolean }
type Op = {
  parameters?: Param[]
  requestBody?: {
    content: { 'application/json': { schema: { properties?: object } } }
  }
}
type Schema = {
  required?: string[]
  properties?: Record<string, { type?: string; anyOf?: { type?: string }[] }>
}
type Spec = {
  paths: Record<string, Record<string, Op>>
  components: { schemas: Record<string, Schema> }
}
const spec = JSON.parse(raw) as Spec

describe('openapi snapshot', () => {
  it('contains the staff paths added since PAN-009', () => {
    const keys = [
      '/api/v1/users/search',
      '/api/v1/apps/{key}/roles/{role_id}/assignment-batches',
      '/api/v1/organizations/{org_id}/invitations/{invitation_id}',
      '/api/v1/audit-logs/export',
      '/api/v1/audit-logs/{audit_log_id}',
      '/api/v1/bug-reports',
      '/api/v1/bug-reports/{report_id}',
      '/api/v1/releases',
      '/api/v1/releases/live',
      '/api/v1/releases/{release_id}',
      '/api/v1/apps/{key}/usage-metrics',
      '/api/v1/apps/{key}/user-usage/{user_id}',
      '/api/v1/deployer-credentials',
      '/api/v1/deployer-credentials/{credential_id}',
    ]
    for (const key of keys) expect(spec.paths[key], key).toBeDefined()
    expect(spec.paths['/api/v1/users/search'].post).toBeDefined()
  })

  it('GET /users accepts include, app and role_id', () => {
    const names = spec.paths['/api/v1/users'].get.parameters!.map((p) => p.name)
    expect(names).toEqual(expect.arrayContaining(['include', 'app', 'role_id']))
    const body =
      spec.paths['/api/v1/users/search'].post.requestBody!.content[
        'application/json'
      ].schema
    expect(Object.keys(body.properties!)).toEqual(
      expect.arrayContaining(['app', 'role_id', 'include'])
    )
  })

  it('If-Match is an optional header on the versioned writes', () => {
    const writes: [string, string][] = [
      ['/api/v1/organizations/{org_id}', 'patch'],
      ['/api/v1/organizations/{org_id}/entitlements/{entitlement_id}', 'patch'],
      ['/api/v1/apps/{key}/roles/{role_id}/permissions', 'put'],
      ['/api/v1/bug-reports/{report_id}', 'patch'],
      ['/api/v1/apps/{key}/usage-metrics/{metric_id}', 'patch'],
    ]
    for (const [path, method] of writes) {
      const header = spec.paths[path]?.[method]?.parameters?.find(
        (p) => p.in === 'header' && /^if-match$/i.test(p.name)
      )
      expect(header, `${method} ${path}`).toBeDefined()
      expect(header!.required).not.toBe(true)
    }
  })

  it('bug report GET and PATCH 200 declare an ETag header', () => {
    for (const method of ['get', 'patch']) {
      const op = spec.paths['/api/v1/bug-reports/{report_id}'][method] as {
        responses: Record<string, { headers?: Record<string, unknown> }>
      }
      expect(op.responses['200'].headers?.ETag, method).toBeDefined()
    }
  })

  it('role read schemas carry assignment_count, is_org_owner, role_name, org_name as required', () => {
    const { schemas } = spec.components
    expect(schemas.RoleDefinitionRead.required).toEqual(
      expect.arrayContaining(['assignment_count', 'is_org_owner', 'is_default'])
    )
    for (const name of ['AssignmentRead', 'RoleHolderRead']) {
      const s = schemas[name]
      expect(s.required, name).toEqual(
        expect.arrayContaining(['role_name', 'org_name'])
      )
      expect(s.properties!.role_name.type).toBe('string')
      expect(s.properties!.org_name.anyOf).toContainEqual({ type: 'null' })
    }
  })
})
