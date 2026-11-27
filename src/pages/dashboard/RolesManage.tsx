import { PageShell } from '@/components/page-shell'
import { RoleManager } from '@/components/rbac/role-manager'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

/** 站点级角色与权限管理（/admin/roles，需相应管理权限） */
export function DashboardRolesManage() {
  return (
    <PageShell className="gap-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">站点角色</CardTitle>
        </CardHeader>
        <CardContent>
          <RoleManager scope="site" />
        </CardContent>
      </Card>
    </PageShell>
  )
}
