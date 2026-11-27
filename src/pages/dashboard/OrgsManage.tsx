import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  addOrgMember,
  createOrg,
  deleteOrg,
  switchOrg,
  listMyOrgs,
  listOrgMembers,
  setOrgMemberRole,
  updateOrg,
} from '@/api/org'
import type { OrgInfo, OrgMemberInfo } from '@shared/api'
import { useAuth } from '@/auth/AuthContext'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Spinner } from '@/components/ui/spinner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { PageShell } from '@/components/page-shell'
import { Pagination } from '@/components/pagination'
import { OrgRoleSelect } from '@/components/rbac/org-role-select'
import { Perm } from '@/lib/permissions'
import { orgRoleName } from '@/lib/roles'

const MEMBER_PAGE_SIZE = 20

/** 站点侧：集中管理所有组织，无需切换当前组织 */
export function DashboardOrgsManage() {
  const { can, user, refreshOrgs } = useAuth()
  const navigate = useNavigate()
  const canListOrgs = can(Perm.SiteOrgList)
  const canOrgPolicy = can(Perm.SiteOrgPolicy)
  const canCreateOrg = can(Perm.SiteOrgCreate)
  const canDeleteOrg = can(Perm.SiteOrgDelete)
  const [orgs, setOrgs] = useState<OrgInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<OrgInfo | null>(null)
  const [members, setMembers] = useState<OrgMemberInfo[]>([])
  const [memberTotal, setMemberTotal] = useState(0)
  const [memberPage, setMemberPage] = useState(1)
  const [memberPageSize, setMemberPageSize] = useState(MEMBER_PAGE_SIZE)
  const [membersLoading, setMembersLoading] = useState(false)
  const [newName, setNewName] = useState('')
  const [newSeatLimit, setNewSeatLimit] = useState(50)
  const [addKeyword, setAddKeyword] = useState('')
  const [saving, setSaving] = useState(false)

  const [brandTitle, setBrandTitle] = useState('')
  const [joinMode, setJoinMode] = useState('auto')
  const [enableAiWeeklyEmail, setEnableAiWeeklyEmail] = useState(true)
  const [enableSpider, setEnableSpider] = useState(true)
  const [forceSync, setForceSync] = useState(false)
  const [enableFetchProblem, setEnableFetchProblem] = useState(true)
  const [enableAiAnalyze, setEnableAiAnalyze] = useState(true)
  const [spiderInterval, setSpiderInterval] = useState(60)
  const [emailSchedule, setEmailSchedule] = useState('30 7 * * *')
  const [status, setStatus] = useState('active')
  const [seatLimit, setSeatLimit] = useState(50)
  /** 修改成员角色前二次确认（与组织设置页一致） */
  const [roleConfirm, setRoleConfirm] = useState<{
    orgId: number
    userId: number
    name: string
    from: string
    to: string
  } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await listMyOrgs({ all: true })
    setLoading(false)
    if (res.success) setOrgs(res.list)
    else toast.error(res.message || '组织列表加载失败，稍后重试')
  }, [])

  useEffect(() => {
    if (canListOrgs) void load()
  }, [canListOrgs, load])

  const loadMembers = useCallback(
    async (orgId: number, page: number, pageSize: number) => {
      setMembersLoading(true)
      const r = await listOrgMembers(orgId, { page, pageSize })
      setMembersLoading(false)
      if (!r.success) {
        toast.error('成员列表加载失败，稍后重试')
        return
      }
      setMembers(r.list)
      setMemberTotal(r.total)
      const maxPage = Math.max(1, Math.ceil(r.total / pageSize) || 1)
      if (page > maxPage) setMemberPage(maxPage)
    },
    [],
  )

  const selectedId = selected?.id

  // 切换组织：重置到第 1 页并填表单
  useEffect(() => {
    if (!selected) {
      setMembers([])
      setMemberTotal(0)
      return
    }
    setBrandTitle(selected.brandTitle || '')
    setJoinMode(selected.joinMode || 'auto')
    setEnableAiWeeklyEmail(selected.enableAiWeeklyEmail !== false)
    setEnableFetchProblem(selected.enableFetchProblem !== false)
    setEnableAiAnalyze(selected.enableAiAnalyze !== false)
    setEnableSpider(selected.enableSpider !== false)
    setForceSync(!!selected.forceSync)
    setSpiderInterval(selected.spiderIntervalMin || 60)
    setEmailSchedule(selected.aiEmailSchedule || '30 7 * * *')
    setStatus(selected.status || 'active')
    setSeatLimit(selected.seatLimit && selected.seatLimit > 0 ? selected.seatLimit : 50)
    setMemberPage(1)
    // 仅在切换组织 id 时重置表单与页码
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // 成员分页加载（角色顺序由后端：团队管理员 > 教练 > 队长 > 成员）
  useEffect(() => {
    if (!selectedId) return
    void loadMembers(selectedId, memberPage, memberPageSize)
  }, [selectedId, memberPage, memberPageSize, loadMembers])

  if (!canListOrgs) {
    return (
      <PageShell>
        <p className="text-sm text-muted-foreground">
          需要站点管理员或获得相应授权后才能集中管理组织。
        </p>
      </PageShell>
    )
  }

  async function saveSelected() {
    if (!selected) return
    setSaving(true)
    const res = await updateOrg({
      id: selected.id,
      brandTitle,
      brandLogo: selected.brandLogo || '',
      brandFavicon: selected.brandFavicon || '',
      joinMode,
      enableAiWeeklyEmail,
      enableFetchProblem,
      enableAiAnalyze,
      enableSpider,
      forceSync,
      spiderIntervalMin: spiderInterval,
      aiEmailSchedule: emailSchedule,
      status,
      name: selected.name,
      seatLimit: Math.max(1, seatLimit || 50),
    })
    setSaving(false)
    if (res.success) {
      toast.success('已保存')
      await load()
      await refreshOrgs()
      if (res.data) setSelected(res.data)
    } else toast.error(res.message || '保存失败，稍后重试')
  }

  async function handleDeleteOrg() {
    if (!selected || selected.isSystem) return
    setSaving(true)
    const res = await deleteOrg(selected.id)
    setSaving(false)
    if (res.success) {
      toast.success(res.message || '已删除组织')
      setSelected(null)
      await load()
      await refreshOrgs()
    } else toast.error(res.message || '删除失败，稍后重试')
  }

  return (
      <PageShell className="mx-auto w-full max-w-5xl gap-6">
        {canCreateOrg ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">创建组织</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field className="flex-1 gap-1.5">
              <FieldLabel htmlFor="new-org-name">组织名称</FieldLabel>
              <Input
                id="new-org-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </Field>
            <Field className="w-full gap-1.5 sm:w-36">
              <FieldLabel htmlFor="new-org-seat-limit">用户数上限</FieldLabel>
              <Input
                id="new-org-seat-limit"
                type="number"
                min={1}
                value={newSeatLimit}
                onChange={(e) => setNewSeatLimit(Number(e.target.value) || 50)}
              />
            </Field>
            <Button
              onClick={() =>
                void createOrg({
                  name: newName,
                  adminUserId: user?.userId,
                  seatLimit: Math.max(1, newSeatLimit || 50),
                }).then(async (r) => {
                  if (r.success) {
                    toast.success('组织已创建，正在打开设置页以便复制邀请链接')
                    setNewName('')
                    setNewSeatLimit(50)
                    await load()
                    await refreshOrgs()
                    if (r.data) {
                      setSelected(r.data)
                      const orgId = r.data.id
                      if (orgId) {
                        const sw = await switchOrg(orgId)
                        if (sw.success) {
                          await refreshOrgs()
                          navigate('/admin/org')
                          return
                        }
                      }
                    }
                  } else toast.error(r.message)
                })
              }
            >
              创建
            </Button>
          </CardContent>
        </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">全部组织</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {loading && (
                <div className="flex justify-center p-6">
                  <Spinner />
                </div>
              )}
              {!loading && orgs.length === 0 && (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>暂无组织</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              )}
              {!loading &&
                orgs.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelected(o)}
                    className={`flex w-full flex-col gap-1 rounded-lg border p-3 text-left text-sm transition hover:bg-muted/50 ${
                      selected?.id === o.id ? 'border-primary bg-muted/40' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <span className="truncate">{o.name}</span>
                      {o.isSystem ? (
                        <Badge variant="secondary" className="shrink-0">
                          公共域
                        </Badge>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {o.status === 'suspended' ? '停用' : '正常'} ·{' '}
                      {o.joinMode === 'review' ? '需审批加入' : '邀请码自动加入'} · 席位{' '}
                      {o.memberCount ?? '—'}
                      {' / '}
                      {o.seatLimit && o.seatLimit > 0 ? o.seatLimit : 50}
                    </span>
                  </button>
                ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {selected ? selected.name : '组织详情'}
              </CardTitle>
              {selected && !selected.isSystem && canDeleteOrg && (
                <CardAction>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button type="button" variant="destructive" size="sm" disabled={saving}>
                        删除组织
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>确认删除组织「{selected.name}」？</AlertDialogTitle>
                        <AlertDialogDescription>
                          删除后成员将回到公共域，此操作无法撤销。
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          disabled={saving}
                          onClick={(e) => {
                            e.preventDefault()
                            void handleDeleteOrg()
                          }}
                        >
                          确认删除
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </CardAction>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {!selected && (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>选择左侧组织</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              )}
              {selected && (
                <>
                  <FieldGroup className="gap-4">
                    <Field>
                      <FieldLabel htmlFor="edit-org-brand">品牌标题</FieldLabel>
                      <Input
                        id="edit-org-brand"
                        value={brandTitle}
                        disabled={!canOrgPolicy}
                        onChange={(e) => setBrandTitle(e.target.value)}
                      />
                    </Field>
                    {canOrgPolicy && (
                      <Field>
                        <FieldLabel htmlFor="edit-org-status">状态</FieldLabel>
                        <Select
                          value={status}
                          onValueChange={setStatus}
                          disabled={selected.isSystem}
                        >
                          <SelectTrigger id="edit-org-status" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="active">正常</SelectItem>
                              <SelectItem value="suspended">停用</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                    <Field>
                      <FieldLabel htmlFor="edit-org-join-mode">加入方式</FieldLabel>
                      <Select
                        value={joinMode}
                        onValueChange={setJoinMode}
                        disabled={!canOrgPolicy}
                      >
                        <SelectTrigger id="edit-org-join-mode" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="auto">邀请码自动通过</SelectItem>
                            <SelectItem value="review">需审批</SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                    {canOrgPolicy && (
                      <Field>
                        <FieldLabel htmlFor="edit-org-seat-limit">用户数上限</FieldLabel>
                        <Input
                          id="edit-org-seat-limit"
                          type="number"
                          min={1}
                          value={seatLimit}
                          onChange={(e) => setSeatLimit(Number(e.target.value) || 50)}
                        />
                        <p className="text-xs text-muted-foreground">
                          当前 {selected.memberCount ?? '—'} /{' '}
                          {seatLimit && seatLimit > 0 ? seatLimit : 50}
                        </p>
                      </Field>
                    )}
                    <Field orientation="horizontal" className="justify-between">
                      <FieldLabel htmlFor="edit-org-weekly-email">周报邮件</FieldLabel>
                      <Switch
                        id="edit-org-weekly-email"
                        checked={enableAiWeeklyEmail}
                        disabled={!canOrgPolicy}
                        onCheckedChange={setEnableAiWeeklyEmail}
                      />
                    </Field>
                    <Field orientation="horizontal" className="justify-between">
                      <FieldLabel htmlFor="edit-org-spider">定时同步</FieldLabel>
                      <Switch
                        id="edit-org-spider"
                        checked={enableSpider}
                        disabled={!canOrgPolicy}
                        onCheckedChange={setEnableSpider}
                      />
                    </Field>
                    {canOrgPolicy && (
                      <>
                        <Field orientation="horizontal" className="justify-between">
                          <FieldLabel htmlFor="edit-org-force-sync">强制同步</FieldLabel>
                          <Switch
                            id="edit-org-force-sync"
                            checked={forceSync}
                            onCheckedChange={setForceSync}
                          />
                        </Field>
                        <Field orientation="horizontal" className="justify-between">
                          <FieldLabel htmlFor="edit-org-fetch-problem">题面爬取</FieldLabel>
                          <Switch
                            id="edit-org-fetch-problem"
                            checked={enableFetchProblem}
                            onCheckedChange={setEnableFetchProblem}
                          />
                        </Field>
                        <Field orientation="horizontal" className="justify-between">
                          <FieldLabel htmlFor="edit-org-ai-analyze">题面 AI 分析</FieldLabel>
                          <Switch
                            id="edit-org-ai-analyze"
                            checked={enableAiAnalyze}
                            onCheckedChange={setEnableAiAnalyze}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="edit-org-spider-interval">
                            数据同步间隔（分钟）
                          </FieldLabel>
                          <Input
                            id="edit-org-spider-interval"
                            type="number"
                            value={spiderInterval}
                            onChange={(e) => setSpiderInterval(Number(e.target.value))}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="edit-org-email-schedule">
                            日报发送时间
                          </FieldLabel>
                          <Input
                            id="edit-org-email-schedule"
                            value={emailSchedule}
                            onChange={(e) => setEmailSchedule(e.target.value)}
                            placeholder="例如 30 7 * * *（每天 7:30）"
                          />
                        </Field>
                      </>
                    )}
                  </FieldGroup>
                  {canOrgPolicy && (
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={saving} onClick={() => void saveSelected()}>
                        {saving ? '保存中…' : '保存参数'}
                      </Button>
                    </div>
                  )}

                  <Field className="border-t pt-4">
                    <FieldLabel htmlFor="org-direct-add-user">
                      直接加入成员
                    </FieldLabel>
                    <div className="flex gap-2">
                      <Input
                        id="org-direct-add-user"
                        placeholder="用户名或昵称"
                        value={addKeyword}
                        onChange={(e) => setAddKeyword(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void addOrgMember({
                            orgId: selected.id,
                            username: addKeyword.trim(),
                          }).then(async (r) => {
                            if (r.success) {
                              toast.success(r.message || '已加入')
                              setAddKeyword('')
                              setMemberPage(1)
                              await loadMembers(selected.id, 1, memberPageSize)
                            } else toast.error(r.message)
                          })
                        }
                      >
                        加入
                      </Button>
                    </div>
                  </Field>

                  <div className="flex flex-col gap-2 border-t pt-4">
                    <h4 className="text-sm font-medium">
                      成员与角色
                      {memberTotal > 0 ? (
                        <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                          {memberTotal}
                        </span>
                      ) : null}
                    </h4>
                    {membersLoading && (
                      <div className="flex justify-center py-4">
                        <Spinner />
                      </div>
                    )}
                    {!membersLoading && members.length === 0 && (
                      <Empty>
                        <EmptyHeader>
                          <EmptyTitle>暂无成员</EmptyTitle>
                        </EmptyHeader>
                      </Empty>
                    )}
                    {!membersLoading &&
                      members.map((m) => (
                        <div
                          key={m.userId}
                          className="flex items-center justify-between gap-2 rounded border p-2 text-sm"
                        >
                          <span className="min-w-0 truncate">
                            {m.name || m.username}
                          </span>
                          <OrgRoleSelect
                            value={m.role || 'member'}
                            actorRole="org_admin"
                            isSiteAdmin
                            triggerClassName="w-36 shrink-0"
                            ariaLabel={`设置「${m.name || m.username}」的角色`}
                            onRoleChange={(role) =>
                              setRoleConfirm({
                                orgId: selected.id,
                                userId: m.userId,
                                name: m.name || m.username,
                                from: m.role || 'member',
                                to: role,
                              })
                            }
                          />
                        </div>
                      ))}
                    {memberTotal > 0 && (
                      <Pagination
                        page={memberPage}
                        total={memberTotal}
                        pageSize={memberPageSize}
                        onChange={setMemberPage}
                        onPageSizeChange={(size) => {
                          setMemberPageSize(size)
                          setMemberPage(1)
                        }}
                        pageSizeOptions={[20, 50, 100]}
                        disabled={membersLoading}
                      />
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <ConfirmDialog
          open={roleConfirm != null}
          onOpenChange={(o) => {
            if (!o) setRoleConfirm(null)
          }}
          title="修改成员角色？"
          description={
            roleConfirm
              ? roleConfirm.to === 'captain' ||
                roleConfirm.to === 'group_leader'
                ? `任命「${orgRoleName(roleConfirm.to)}」须指定分组或分队，请切换到该组织后在「成员与角色」页完成。`
                : `将「${roleConfirm.name}」设为「${orgRoleName(roleConfirm.to)}」？`
              : ''
          }
          confirmLabel={
            roleConfirm &&
            (roleConfirm.to === 'captain' ||
              roleConfirm.to === 'group_leader')
              ? '知道了'
              : '确认修改'
          }
          onConfirm={() => {
            if (!roleConfirm) return
            const target = roleConfirm
            setRoleConfirm(null)
            if (
              target.to === 'captain' ||
              target.to === 'group_leader'
            ) {
              return
            }
            void setOrgMemberRole(target.orgId, target.userId, target.to).then(
              async (r) => {
                if (r.success) {
                  toast.success('已更新角色')
                  await loadMembers(target.orgId, memberPage, memberPageSize)
                } else toast.error(r.message)
              },
            )
          }}
        />
      </PageShell>
  )
}
