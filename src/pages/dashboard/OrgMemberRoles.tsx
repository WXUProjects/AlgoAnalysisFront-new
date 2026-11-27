import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthContext'
import { listOrgMembers, removeOrgMember, setOrgMemberRole } from '@/api/org'
import { listAllGroups } from '@/api/group'
import { listSquads } from '@/api/squad'
import type { GroupInfo, OrgMemberInfo, SquadInfo } from '@shared/api'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { PageShell } from '@/components/page-shell'
import { Pagination } from '@/components/pagination'
import { OrgRoleSelect } from '@/components/rbac/org-role-select'
import { useListQueryState } from '@/hooks/use-list-query-state'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Perm } from '@/lib/permissions'
import {
  canRemoveOrgRole,
  OrgRole,
  orgRoleName,
  roleNeedsScope,
} from '@/lib/roles'

const DEFAULT_MEMBER_PAGE_SIZE = 10

/** 组织成员任命：设置成员角色 / 移出组织（/admin/user?tab=member-roles） */
export function DashboardOrgMemberRoles() {
  const { currentOrg, user, can, isSiteAdmin } = useAuth()
  const orgId = currentOrg?.id || user?.orgId || 0
  const canSetMemberRole = can(Perm.OrgMemberRole)
  const canRemoveMember = can(Perm.OrgMemberRemove)
  const canViewMembers = canSetMemberRole || canRemoveMember
  const isSystemOrg = Boolean(currentOrg?.isSystem)
  const myUserId = user?.userId || 0
  // 站管 / 组织管理员可任命全部五档（含 org_admin）；其余严格低于自己
  const actorRole = isSiteAdmin
    ? OrgRole.OrgAdmin
    : user?.orgRole || OrgRole.Member

  const {
    page: memberPage,
    pageSize: memberPageSize,
    setPage: setMemberPage,
    setPageSize: setMemberPageSize,
  } = useListQueryState({
    pageKey: 'mpage',
    pageSizeKey: 'mpageSize',
    defaultPageSize: DEFAULT_MEMBER_PAGE_SIZE,
  })

  const [members, setMembers] = useState<OrgMemberInfo[]>([])
  const [memberTotal, setMemberTotal] = useState(0)
  const [memberKeyword, setMemberKeyword] = useState('')
  const [memberKeywordDraft, setMemberKeywordDraft] = useState('')
  const [membersLoading, setMembersLoading] = useState(false)
  const membersRequestId = useRef(0)

  const [roleConfirm, setRoleConfirm] = useState<{
    userId: number
    name: string
    from: string
    to: string
  } | null>(null)
  const [scopeGroupId, setScopeGroupId] = useState<string>('')
  const [scopeSquadId, setScopeSquadId] = useState<string>('')
  const [groups, setGroups] = useState<GroupInfo[]>([])
  const [squads, setSquads] = useState<SquadInfo[]>([])
  const [scopeLoading, setScopeLoading] = useState(false)

  const [removeConfirm, setRemoveConfirm] = useState<{
    userId: number
    name: string
  } | null>(null)

  const loadMembers = useCallback(async () => {
    if (!orgId || !canViewMembers) return
    const rid = ++membersRequestId.current
    setMembersLoading(true)
    const r = await listOrgMembers(orgId, {
      page: memberPage,
      pageSize: memberPageSize,
      keyword: memberKeyword,
    })
    if (rid !== membersRequestId.current) return
    setMembersLoading(false)
    if (r.success) {
      setMembers(r.list)
      setMemberTotal(r.total)
    }
  }, [orgId, canViewMembers, memberPage, memberPageSize, memberKeyword])

  useEffect(() => {
    void loadMembers()
  }, [loadMembers])

  // 打开任命确认时加载分组/分队
  useEffect(() => {
    if (!roleConfirm || !orgId) return
    const need = roleNeedsScope(roleConfirm.to)
    if (!need) {
      setScopeGroupId('')
      setScopeSquadId('')
      return
    }
    setScopeLoading(true)
    setScopeGroupId('')
    setScopeSquadId('')
    void Promise.all([listAllGroups(), listSquads({ orgId })]).then(
      ([g, s]) => {
        setScopeLoading(false)
        if (g.success && g.data) setGroups(g.data.list)
        if (s.success && s.data) setSquads(s.data)
      },
    )
  }, [roleConfirm, orgId])

  const squadsByGroup = useMemo(() => {
    const groupMap = new Map(groups.map((g) => [g.id, g.name]))
    const buckets = new Map<number, { label: string; items: SquadInfo[] }>()
    for (const s of squads) {
      const gid = s.groupId || 0
      const label =
        (gid ? groupMap.get(gid) || `分组 #${gid}` : '未分组')
      const entry = buckets.get(gid)
      if (entry) entry.items.push(s)
      else buckets.set(gid, { label, items: [s] })
    }
    return Array.from(buckets.entries())
  }, [squads, groups])

  const scopeLabel = useMemo(() => {
    if (!roleConfirm) return ''
    if (roleConfirm.to === OrgRole.GroupLeader) {
      const g = groups.find((x) => String(x.id) === scopeGroupId)
      return g?.name || ''
    }
    if (roleConfirm.to === OrgRole.Captain) {
      const sq = squads.find((x) => String(x.id) === scopeSquadId)
      const g = groups.find((x) => x.id === sq?.groupId)
      if (sq && g) return `${g.name} · ${sq.name}`
      return sq?.name || ''
    }
    return ''
  }, [roleConfirm, groups, squads, scopeGroupId, scopeSquadId])

  if (!canViewMembers) {
    return (
      <PageShell>
        <p className="text-sm text-muted-foreground">
          需要「设置成员角色」或「移除成员」权限才能访问这里。
        </p>
      </PageShell>
    )
  }

  return (
    <PageShell className="gap-3">
      <Card className="gap-0 py-0 overflow-hidden">
        <CardHeader className="flex flex-col gap-3 border-b px-4 py-3">
          <CardTitle className="text-base">成员与角色</CardTitle>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault()
              setMemberPage(1)
              setMemberKeyword(memberKeywordDraft.trim())
            }}
          >
            <Input
              className="sm:max-w-xs"
              placeholder="搜索组织内名称或用户名"
              value={memberKeywordDraft}
              onChange={(e) => setMemberKeywordDraft(e.target.value)}
              aria-label="搜索成员"
            />
            <div className="flex gap-2">
              <Button type="submit" variant="secondary" size="sm">
                搜索
              </Button>
              {(memberKeyword || memberKeywordDraft) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMemberKeywordDraft('')
                    setMemberKeyword('')
                    setMemberPage(1)
                  }}
                >
                  清空
                </Button>
              )}
            </div>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {membersLoading ? (
            <div className="p-4">
              <Skeleton className="h-40 w-full" />
            </div>
          ) : members.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {memberKeyword
                ? `没有找到与「${memberKeyword}」相关的成员`
                : '暂时还没有成员'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>成员</TableHead>
                  <TableHead className="w-48">角色</TableHead>
                  {canRemoveMember && (
                    <TableHead className="w-20 text-right">操作</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => {
                  const label =
                    m.name || m.orgDisplayName || m.username || String(m.userId)
                  // 收紧：只能移除严格低于自己的成员（站管除外）
                  const canRemove =
                    canRemoveMember &&
                    !isSystemOrg &&
                    m.userId !== myUserId &&
                    canRemoveOrgRole(actorRole, m.role, { isSiteAdmin })
                  const scopes = m.scopes || []
                  const scopeHint =
                    scopes.length > 0
                      ? scopes
                          .map((s) => {
                            if (s.label) return s.label
                            if (s.scopeType === 'group') {
                              return `组长 · ${s.scopeName || `分组 #${s.scopeId}`}`
                            }
                            const g = s.groupName ? `${s.groupName} / ` : ''
                            return `队长 · ${g}${s.scopeName || `分队 #${s.scopeId}`}`
                          })
                          .join('；')
                      : ''
                  return (
                    <TableRow key={m.userId}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="hidden size-8 sm:flex">
                            <AvatarImage src={m.avatar || undefined} />
                            <AvatarFallback>{label.slice(0, 1)}</AvatarFallback>
                          </Avatar>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <Link
                              to={
                                m.username
                                  ? `/profile/${m.username}`
                                  : `/profile?id=${m.userId}`
                              }
                              className="w-fit font-medium hover:underline"
                            >
                              {label}
                            </Link>
                            {m.username ? (
                              <span className="truncate text-xs text-muted-foreground">
                                @{m.username}
                              </span>
                            ) : null}
                            {scopeHint ? (
                              <span className="text-xs text-muted-foreground">
                                {scopeHint}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {canSetMemberRole ? (
                          <OrgRoleSelect
                            value={m.role || 'member'}
                            actorRole={actorRole}
                            isSiteAdmin={isSiteAdmin}
                            triggerClassName="w-36"
                            ariaLabel={`设置「${label}」的角色`}
                            onRoleChange={(role) =>
                              setRoleConfirm({
                                userId: m.userId,
                                name: label,
                                from: m.role || 'member',
                                to: role,
                              })
                            }
                          />
                        ) : (
                          <Badge variant="outline">{orgRoleName(m.role)}</Badge>
                        )}
                      </TableCell>
                      {canRemoveMember && (
                        <TableCell className="text-right">
                          {canRemove ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setRemoveConfirm({
                                  userId: m.userId,
                                  name: label,
                                })
                              }
                            >
                              移除
                            </Button>
                          ) : null}
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Pagination
        page={memberPage}
        total={memberTotal}
        pageSize={memberPageSize}
        onChange={setMemberPage}
        onPageSizeChange={setMemberPageSize}
        disabled={membersLoading}
      />

      <ConfirmDialog
        open={roleConfirm != null}
        onOpenChange={(o) => {
          if (!o) {
            setRoleConfirm(null)
            setScopeGroupId('')
            setScopeSquadId('')
          }
        }}
        title="修改成员角色？"
        description={
          roleConfirm ? (
            <div className="flex flex-col gap-3">
              <p>
                将「{roleConfirm.name}」设为「{orgRoleName(roleConfirm.to)}」。
              </p>
              {roleNeedsScope(roleConfirm.to) ? (
                scopeLoading ? (
                  <Skeleton className="h-9 w-full" />
                ) : (
                  <div className="flex flex-col gap-3 text-foreground">
                    {roleConfirm.to === OrgRole.GroupLeader && (
                      <Field className="gap-1.5">
                        <FieldLabel htmlFor="org-role-scope-group">
                          管理分组
                        </FieldLabel>
                        <Select
                          value={scopeGroupId}
                          onValueChange={(v) => setScopeGroupId(v || '')}
                        >
                          <SelectTrigger id="org-role-scope-group">
                            <SelectValue placeholder="选择分组" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {groups.map((g) => (
                                <SelectItem key={g.id} value={String(g.id)}>
                                  {g.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                    {roleConfirm.to === OrgRole.Captain && (
                      <Field className="gap-1.5">
                        <FieldLabel htmlFor="org-role-scope-squad">
                          管理分队
                        </FieldLabel>
                        <Select
                          value={scopeSquadId}
                          onValueChange={(v) => setScopeSquadId(v || '')}
                        >
                          <SelectTrigger id="org-role-scope-squad">
                            <SelectValue placeholder="选择分队" />
                          </SelectTrigger>
                          <SelectContent>
                            {squadsByGroup.length === 0 ? (
                              <SelectGroup>
                                <SelectItem value="__empty" disabled>
                                  暂无分队
                                </SelectItem>
                              </SelectGroup>
                            ) : (
                              squadsByGroup.map(([gid, bucket]) => (
                                <SelectGroup key={gid}>
                                  <SelectLabel>{bucket.label}</SelectLabel>
                                  {bucket.items.map((s) => (
                                    <SelectItem key={s.id} value={String(s.id)}>
                                      {s.name}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                  </div>
                )
              ) : null}
            </div>
          ) : (
            ''
          )
        }
        confirmLabel="确认修改"
        disabled={
          !!roleConfirm &&
          ((roleConfirm.to === OrgRole.GroupLeader && !scopeGroupId) ||
            (roleConfirm.to === OrgRole.Captain && !scopeSquadId) ||
            scopeLoading)
        }
        onConfirm={() => {
          if (!roleConfirm || !orgId) return
          const target = roleConfirm
          const need = roleNeedsScope(target.to)
          let scope:
            | { scopeType: 'group' | 'squad'; scopeId: number }
            | undefined
          if (need === 'group') {
            if (!scopeGroupId) {
              toast.error('先选要管理的分组')
              return
            }
            scope = { scopeType: 'group', scopeId: Number(scopeGroupId) }
          } else if (need === 'squad') {
            if (!scopeSquadId) {
              toast.error('先选要管理的分队')
              return
            }
            scope = { scopeType: 'squad', scopeId: Number(scopeSquadId) }
          }
          const labelSnap = scopeLabel
          setRoleConfirm(null)
          void setOrgMemberRole(orgId, target.userId, target.to, scope).then(
            async (r) => {
              if (r.success) {
                const extra = labelSnap ? `（${labelSnap}）` : ''
                toast.success(`已更新为${orgRoleName(target.to)}${extra}`)
                await loadMembers()
              } else toast.error(r.message)
            },
          )
        }}
      />

      <ConfirmDialog
        open={removeConfirm != null}
        onOpenChange={(o) => {
          if (!o) setRemoveConfirm(null)
        }}
        title="移出组织？"
        description={
          removeConfirm ? `确定将「${removeConfirm.name}」移出本组织？` : ''
        }
        confirmLabel="确认移除"
        destructive
        onConfirm={() => {
          if (!removeConfirm || !orgId) return
          const target = removeConfirm
          setRemoveConfirm(null)
          void removeOrgMember(orgId, target.userId).then(async (r) => {
            if (r.success) {
              toast.success(r.message || '已移除成员')
              await loadMembers()
            } else toast.error(r.message || '移除失败，稍后重试')
          })
        }}
      />
    </PageShell>
  )
}
