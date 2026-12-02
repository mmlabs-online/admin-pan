import { fakeApi } from '@/test-utils/api'
import { WithPermissions } from '@/test-utils/permissions'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { type User } from '../data/schema'
import { UserAccessCell } from './user-access-cell'
import { UsersProvider } from './users-provider'

const BASE: User = {
  id: '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01',
  email: 'alice@example.com',
  display_name: null,
  status: 'active',
  email_verified_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}
const role = (role_key: string, org_id: string | null) => ({
  assignment_id: `00000000-0000-4000-8000-${role_key}${org_id ?? ''}`,
  role_id: `10000000-0000-4000-8000-${role_key}`,
  role_key,
  org_id,
  expires_at: null,
})
const withAccess = (
  roles: ReturnType<typeof role>[],
  access_truncated = false,
  app_status: 'active' | 'disabled' = 'active'
) =>
  ({
    ...BASE,
    access: [{ app: 'calechip', app_status, roles }],
    access_truncated,
  }) as User

const { client } = fakeApi(() => new Response(null, { status: 500 }))
const renderCell = (
  user: User,
  granted?: Parameters<typeof WithPermissions>[0]['granted']
) => {
  const tree = (
    <UsersProvider api={client}>
      <UserAccessCell user={user} />
    </UsersProvider>
  )
  return render(
    granted ? <WithPermissions granted={granted}>{tree}</WithPermissions> : tree
  )
}
const five = [
  role('calechip:a', null),
  role('calechip:b', 'o1'),
  role('calechip:b', 'o2'),
  role('calechip:c', null),
  role('calechip:d', null),
]

describe('UserAccessCell', () => {
  it('renders role keys with App-wide / 1 org / N orgs in API order', async () => {
    const screen = await renderCell(
      withAccess([
        role('calechip:a', null),
        role('calechip:b', 'o1'),
        role('calechip:c', 'o1'),
        role('calechip:c', 'o2'),
      ])
    )
    const items = screen.getByRole('listitem').elements()
    expect(items.map((e) => e.textContent)).toEqual([
      'calechip:a · App-wide',
      'calechip:b · 1 org',
      'calechip:c · 2 orgs',
    ])
  })

  it('empty access shows No roles', async () => {
    const screen = await renderCell(withAccess([]))
    await expect.element(screen.getByText('No roles')).toBeVisible()
  })

  it('missing access (UserRead row) shows "—" with sr-only "Access not available", not "No roles"', async () => {
    const screen = await renderCell(BASE)
    await expect
      .element(screen.getByText('Access not available'))
      .toBeInTheDocument()
    await expect.element(screen.getByText('No roles')).not.toBeInTheDocument()
  })

  it('4+ chips: 3 shown and a "+N more" button', async () => {
    const screen = await renderCell(withAccess(five))
    expect(screen.getByRole('listitem').elements()).toHaveLength(3)
    await expect
      .element(screen.getByRole('button', { name: /^\+1 more/ }))
      .toBeVisible()
  })

  it('truncated with hidden chips: "+N more (list truncated)"; without hidden chips: "More (list truncated)"', async () => {
    const a = await renderCell(withAccess(five, true))
    await expect
      .element(a.getByRole('button', { name: /^\+1 more \(list truncated\)/ }))
      .toBeVisible()
    await a.unmount()
    const b = await renderCell(withAccess([role('calechip:a', null)], true))
    await expect
      .element(b.getByRole('button', { name: /^More \(list truncated\)/ }))
      .toBeVisible()
  })

  it('disabled app is named in the chip text (not colour only)', async () => {
    const screen = await renderCell(
      withAccess([role('calechip:a', null)], false, 'disabled')
    )
    await expect
      .element(screen.getByText('calechip:a · App-wide · app disabled'))
      .toBeVisible()
  })

  it('"+N more" is a native button whose accessible name starts with its visible text and names the user', async () => {
    const screen = await renderCell(withAccess(five))
    const btn = screen.getByRole('button', {
      name: '+1 more, show all access for alice@example.com',
    })
    await expect.element(btn).toBeVisible()
    expect(btn.element().tagName).toBe('BUTTON')
  })

  it('without admin:users:read the overflow is plain text, not a button', async () => {
    const screen = await renderCell(withAccess(five), [])
    await expect.element(screen.getByText('+1 more')).toBeVisible()
    await expect.element(screen.getByRole('button')).not.toBeInTheDocument()
  })

  it('API strings render as text (role_key with markup stays literal)', async () => {
    const screen = await renderCell(
      withAccess([role('calechip:<b>x</b>', null)])
    )
    await expect
      .element(screen.getByText('calechip:<b>x</b> · App-wide'))
      .toBeVisible()
    expect(document.querySelector('b')).toBeNull()
  })
})
