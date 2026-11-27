import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthContext'
import { joinOrg, leaveOrg, listOrgInvites, reviewOrgInvite, setOrgDisplayName } from '@/api/org'
import type { OrgInfo } from '@shared/api'
import { orgRoleName } from '@/lib/roles'
import { PageShell } from '@/components/page-shell'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

export function OrgHub() {
  const { orgs, currentOrg, switchOrg, refreshOrgs, sync, user } = useAuth()
  const [code, setCode] = useState('')
  const [orgDisplayName, setOrgDisplayNameInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingInvites, setPendingInvites] = useState<
    { id: number; orgName: string; inviterName?: string }[]
  >([])

  async function loadPendingInvites() {
    const res = await listOrgInvites()
    if (res.success) {
      setPendingInvites(
        res.list
          .filter((i) => i.status === 'pending')
          .map((i) => ({
            id: i.id,
            orgName: i.orgName || '本组织',
            inviterName: i.inviterName || i.name,
          })),
      )
    }
  }

  async function handleInviteReview(id: number, approve: boolean) {
    const res = await reviewOrgInvite(id, approve)
    if (!res.success) {
      toast.error(res.message || '操作失败，稍后重试')
      return
    }
    toast.success(approve ? '已同意，欢迎加入' : '已拒绝')
    await loadPendingInvites()
    if (approve) {
      await refreshOrgs()
      await sync()
    }
  }

  useEffect(() => {
    void loadPendingInvites()
  }, [])

  const [editOrg, setEditOrg] = useState<OrgInfo | null>(null)
  const [editName, setEditName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [leaveTarget, setLeaveTarget] = useState<{
    id: number
    name: string
    isSystem?: boolean
  } | null>(null)
  const [leaving, setLeaving] = useState(false)

  async function handleJoin() {
    if (!code.trim()) {
      toast.error('邀请码要填哦')
      return
    }
    if (!orgDisplayName.trim()) {
      toast.error('组织里的名字要填哦')
      return
    }
    setLoading(true)
    const res = await joinOrg(code.trim(), orgDisplayName.trim())
    setLoading(false)
    if (res.success) {
      toast.success(res.message || '已提交加入申请')
      setCode('')
      setOrgDisplayNameInput('')
      await refreshOrgs()
    } else {
      toast.error(res.message || '没加进去，过会儿再试')
    }
  }

  function requestLeave(orgId: number, name: string, isSystem?: boolean) {
    if (isSystem) {
      toast.error('公共域为默认组织，无法退出')
      return
    }
    setLeaveTarget({ id: orgId, name, isSystem })
  }

  async function confirmLeave() {
    if (!leaveTarget) return
    setLeaving(true)
    const res = await leaveOrg(leaveTarget.id)
    setLeaving(false)
    if (res.success) {
      toast.success('已退出组织')
      setLeaveTarget(null)
      // 退出当前组织时后端会签发新 JWT；必须 sync 刷新 orgId/orgRole
      await sync()
    } else {
      toast.error(res.message || '没退成，过会儿再试')
    }
  }

  function openEditDisplayName(o: OrgInfo) {
    setEditOrg(o)
    setEditName((o.orgDisplayName || '').trim())
  }

  async function handleSaveDisplayName() {
    if (!editOrg) return
    const name = editName.trim()
    if (!name) {
      toast.error('组织里的名字要填哦')
      return
    }
    if ([...name].length > 32) {
      toast.error('组织内名称最多 32 个字哦')
      return
    }
    setSavingName(true)
    const res = await setOrgDisplayName({
      orgId: editOrg.id,
      orgDisplayName: name,
    })
    setSavingName(false)
    if (res.success) {
      toast.success(res.message || '已更新组织内名称')
      setEditOrg(null)
      await refreshOrgs()
    } else {
      toast.error(res.message || '没更新成，过会儿再试')
    }
  }

  return (
    <PageShell className="mx-auto max-w-3xl gap-6">
      <h1 className="text-xl font-semibold">我的组织</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">当前组织</CardTitle>
          <CardDescription>
            {currentOrg?.name || '未选择'} · {orgRoleName(user?.orgRole)}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {orgs.length === 0 && (
            <p className="text-sm text-muted-foreground">暂时读不到组织信息，重新登录再看看。</p>
          )}
          {orgs.map((o) => {
            const nameKind = o.isSystem ? '昵称' : '队内名'
            return (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <span>{o.name}</span>
                    {o.isSystem && o.name !== '公共域' ? (
                      <Badge variant="outline">公共域</Badge>
                    ) : null}
                    {o.id === user?.orgId ? (
                      <Badge variant="secondary">当前</Badge>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {orgRoleName(o.myRole)} · {nameKind}：
                    {o.orgDisplayName || '未设置'}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEditDisplayName(o)}>
                    {o.isSystem ? '改昵称' : '改队内名'}
                  </Button>
                  {o.id !== user?.orgId && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void switchOrg(o.id).then((r) => {
                          if (r.success) toast.success('已切换')
                          else toast.error(r.message)
                        })
                      }
                    >
                      切换
                    </Button>
                  )}
                  {!o.isSystem && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => requestLeave(o.id, o.name, o.isSystem)}
                    >
                      退出
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </CardContent>
      </Card>

      {pendingInvites.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">待处理的邀请</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium">「{inv.orgName}」邀请你加入</div>
                  {inv.inviterName ? (
                    <div className="text-xs text-muted-foreground">
                      邀请人：{inv.inviterName}
                    </div>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleInviteReview(inv.id, false)}
                  >
                    拒绝
                  </Button>
                  <Button size="sm" onClick={() => void handleInviteReview(inv.id, true)}>
                    同意加入
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">加入团队</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-3">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="invite">团队邀请码</FieldLabel>
              <Input
                id="invite"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="输入邀请码"
              />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="org-display-name">队内名</FieldLabel>
              <Input
                id="org-display-name"
                value={orgDisplayName}
                onChange={(e) => setOrgDisplayNameInput(e.target.value)}
                placeholder="在团队内展示的名称"
                maxLength={32}
              />
            </Field>
            <Button disabled={loading} onClick={() => void handleJoin()} className="sm:w-fit">
              {loading ? '提交中…' : '加入'}
            </Button>
          </FieldGroup>
        </CardContent>
      </Card>

      <AlertDialog
        open={!!leaveTarget}
        onOpenChange={(open) => {
          if (!open && !leaving) setLeaveTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>退出组织？</AlertDialogTitle>
            <AlertDialogDescription>
              确定退出「{leaveTarget?.name}」？退出后需重新凭邀请码加入。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={leaving}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={leaving}
              onClick={(e) => {
                e.preventDefault()
                void confirmLeave()
              }}
            >
              {leaving ? '退出中…' : '确认退出'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={!!editOrg}
        onOpenChange={(open) => {
          if (!open) setEditOrg(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editOrg?.isSystem ? '修改昵称' : '修改队内名'}
            </DialogTitle>
            <DialogDescription>
              {editOrg
                ? editOrg.isSystem
                  ? '在公共域展示。'
                  : `在「${editOrg.name}」展示。`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-3">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="edit-org-display-name">
                {editOrg?.isSystem ? '昵称' : '队内名'}
              </FieldLabel>
              <Input
                id="edit-org-display-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder={editOrg?.isSystem ? '输入站内昵称' : '真实姓名或队内常用名'}
                maxLength={32}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveDisplayName()
                }}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOrg(null)} disabled={savingName}>
              取消
            </Button>
            <Button disabled={savingName} onClick={() => void handleSaveDisplayName()}>
              {savingName ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
