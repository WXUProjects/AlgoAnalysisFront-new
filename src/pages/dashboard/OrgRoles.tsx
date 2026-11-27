import { useAuth } from '@/auth/AuthContext'
import { PageShell } from '@/components/page-shell'
import { RoleManager } from '@/components/rbac/role-manager'

/** 组织级角色与权限管理（/admin/user?tab=roles，需组织角色管理权限） */
export function DashboardOrgRoles() {
  const { currentOrg, user } = useAuth()
  const orgId = currentOrg?.id || user?.orgId || 0
  return (
    <PageShell className="gap-3">
      {orgId > 0 ? (
        <RoleManager scope="org" orgId={orgId} />
      ) : (
        <p className="text-sm text-muted-foreground">先选择组织。</p>
      )}
    </PageShell>
  )
}
