import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Link2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthContext'
import {
  cancelOrgInvite,
  getInvite,
  inviteOrgMember,
  listOrgInvites,
  rotateInvite,
  updateOrg,
} from '@/api/org'
import { getProfileByName } from '@/api/profile'
import { uploadImage } from '@/api/upload'
import type { OrgInviteInfo, UserProfile } from '@shared/api'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ImageUploadTile } from '@/components/image-upload-tile'
import { PageShell } from '@/components/page-shell'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { buildDomainShareUrl } from '@/lib/domain-hint'
import { buildOrgInviteUrl } from '@/lib/org-invite'
import { Perm } from '@/lib/permissions'

export function DashboardOrgSettings() {
  const { currentOrg, user, refreshOrgs, can } = useAuth()
  const orgId = currentOrg?.id || user?.orgId || 0

  // 细粒度权限判定（站管 / 团队管理员 / 自定义角色统一走 can()）
  // 训练报告已统一到「组织数据」页，本页不再挂报告入口
  const canEditInfo = can(Perm.OrgInfoWrite)
  const canTogglePolicy = can(Perm.OrgPolicyToggle)
  const canEditOrg = canEditInfo || canTogglePolicy
  const canSitePolicy = can(Perm.SiteOrgPolicy)
  const canAddMember = can(Perm.OrgMemberAdd)
  const canReviewJoin = can(Perm.OrgJoinReview)
  const canViewInvite = can(Perm.OrgInviteView)
  const canRotateInvite = can(Perm.OrgInviteRotate)

  const [brandTitle, setBrandTitle] = useState('')
  const [brandLogo, setBrandLogo] = useState('')
  const [logoUploading, setLogoUploading] = useState(false)
  const [joinMode, setJoinMode] = useState('auto')
  const [enableAiWeeklyEmail, setEnableAiWeeklyEmail] = useState(true)
  const [enableSpider, setEnableSpider] = useState(true)
  const [spiderInterval, setSpiderInterval] = useState(60)
  const [emailSchedule, setEmailSchedule] = useState('30 7 * * *')
  const [inviteCode, setInviteCode] = useState('')
  const [addSearch, setAddSearch] = useState('')
  const [addCandidates, setAddCandidates] = useState<UserProfile[]>([])
  const [addSearching, setAddSearching] = useState(false)
  const [sentInvites, setSentInvites] = useState<OrgInviteInfo[]>([])
  const [invitesLoading, setInvitesLoading] = useState(false)

  const domainShareKey = useMemo(() => {
    const slug = (currentOrg?.slug || '').trim()
    if (slug) return slug
    if (orgId > 0) return String(orgId)
    return ''
  }, [currentOrg?.slug, orgId])

  const domainShareUrl = useMemo(
    () => (domainShareKey ? buildDomainShareUrl(domainShareKey) : ''),
    [domainShareKey],
  )

  function copyDomainShareUrl() {
    if (!domainShareUrl) {
      toast.error('暂时生成不了链接，确认已选中组织')
      return
    }
    void navigator.clipboard.writeText(domainShareUrl).then(
      () => toast.success('已复制本域入口链接'),
      () => toast.error('复制失败，请手动选择复制'),
    )
  }

  useEffect(() => {
    if (!orgId) return
    let cancelled = false
    setBrandTitle(currentOrg?.brandTitle || '')
    setBrandLogo(currentOrg?.brandLogo || '')
    setJoinMode(currentOrg?.joinMode || 'auto')
    setEnableAiWeeklyEmail(currentOrg?.enableAiWeeklyEmail !== false)
    setEnableSpider(currentOrg?.enableSpider !== false)
    setSpiderInterval(currentOrg?.spiderIntervalMin || 60)
    setEmailSchedule(currentOrg?.aiEmailSchedule || '30 7 * * *')
    if (canViewInvite) {
      void getInvite(orgId).then((r) => {
        if (cancelled) return
        if (r.inviteCode) setInviteCode(r.inviteCode)
      })
    }
    if (canAddMember) {
      void listOrgInvites({ orgId }).then((r) => {
        if (cancelled) return
        if (r.success) setSentInvites(r.list)
      })
    }
    return () => {
      cancelled = true
    }
    // 仅在切换组织时重置草稿；依赖整个 currentOrg 会因对象引用变化反复重跑
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, currentOrg?.id, canViewInvite, canAddMember])

  useEffect(() => {
    if (!addSearch.trim()) {
      setAddCandidates([])
      return
    }
    let cancelled = false
    const t = window.setTimeout(async () => {
      setAddSearching(true)
      const res = await getProfileByName(addSearch.trim())
      if (cancelled) return
      setAddSearching(false)
      if (res.success) setAddCandidates(res.data || [])
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [addSearch])

  async function onLogoUpload(file: File | null) {
    if (!file) return
    setLogoUploading(true)
    const res = await uploadImage(file, 'site')
    setLogoUploading(false)
    if (!res.success || !res.data?.url) {
      toast.error(res.message || '上传失败，稍后重试')
      return
    }
    setBrandLogo(res.data.url)
    toast.success('已上传，请点保存生效')
  }

  async function save() {
    if (!orgId) return
    const payload: Record<string, unknown> = {
      id: orgId,
      brandTitle,
      brandLogo,
      brandFavicon: currentOrg?.brandFavicon || '',
      joinMode,
      enableAiWeeklyEmail,
      enableSpider,
    }
    if (canSitePolicy) {
      payload.spiderIntervalMin = spiderInterval
      payload.aiEmailSchedule = emailSchedule
    }
    const res = await updateOrg(payload)
    if (res.success) {
      toast.success('已保存')
      await refreshOrgs()
    } else toast.error(res.message || '保存失败，稍后重试')
  }

  async function refreshSentInvites() {
    if (!orgId) return
    setInvitesLoading(true)
    const res = await listOrgInvites({ orgId })
    setInvitesLoading(false)
    if (res.success) setSentInvites(res.list)
  }

  async function onCancelInvite(inviteId: number) {
    const res = await cancelOrgInvite(inviteId)
    if (res.success) {
      toast.success(res.message || '已撤回邀请')
      await refreshSentInvites()
    } else toast.error(res.message || '撤回失败，稍后重试')
  }

  // 按持有的权限决定可见区块；一个都没有则拒绝访问
  // （成员任命与角色管理已迁至「成员与分组」页 /admin/user；训练报告在「组织数据」）
  const hasOrgAdminAccess =
    canEditOrg || canAddMember || canReviewJoin || canViewInvite
  if (!hasOrgAdminAccess) {
    return (
      <PageShell>
        <p className="text-sm text-muted-foreground">
          你还没有本组织的设置权限。训练报告去「组织数据」看；要改品牌或邀请的话，找团队管理员开通。
        </p>
      </PageShell>
    )
  }

  return (
    <PageShell className="mx-auto w-full max-w-3xl gap-6">
      {canEditOrg ? (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">组织品牌与加入方式</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <FieldGroup className="gap-4">
            {canEditInfo && (
              <>
                <Field>
                  <FieldLabel htmlFor="org-brand-title">组织名称</FieldLabel>
                  <Input
                    id="org-brand-title"
                    value={brandTitle}
                    onChange={(e) => setBrandTitle(e.target.value)}
                  />
                </Field>
                <ImageUploadTile
                  label="组织 Logo"
                  value={brandLogo}
                  uploading={logoUploading}
                  sizeClass="size-28"
                  onFile={(file) => void onLogoUpload(file)}
                />
                <Field>
                  <FieldLabel htmlFor="org-join-mode">加入方式</FieldLabel>
                  <Select value={joinMode} onValueChange={setJoinMode}>
                    <SelectTrigger id="org-join-mode" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="auto">邀请码自动通过</SelectItem>
                        <SelectItem value="review">需管理员审批</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </>
            )}
            {canTogglePolicy && (
              <>
                <Field orientation="horizontal" className="justify-between">
                  <FieldLabel htmlFor="org-weekly-email">周报邮件</FieldLabel>
                  <Switch
                    id="org-weekly-email"
                    checked={enableAiWeeklyEmail}
                    onCheckedChange={setEnableAiWeeklyEmail}
                  />
                </Field>
                <Field orientation="horizontal" className="justify-between">
                  <FieldLabel htmlFor="org-spider">定时同步</FieldLabel>
                  <Switch
                    id="org-spider"
                    checked={enableSpider}
                    onCheckedChange={setEnableSpider}
                  />
                </Field>
              </>
            )}
            {canSitePolicy && (
              <>
                <Field>
                  <FieldLabel htmlFor="org-spider-interval">
                    数据同步间隔（分钟）
                  </FieldLabel>
                  <Input
                    id="org-spider-interval"
                    type="number"
                    value={spiderInterval}
                    onChange={(e) => setSpiderInterval(Number(e.target.value))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="org-email-schedule">日报发送时间</FieldLabel>
                  <Input
                    id="org-email-schedule"
                    value={emailSchedule}
                    onChange={(e) => setEmailSchedule(e.target.value)}
                    placeholder="例如 30 7 * * *（每天 7:30）"
                  />
                </Field>
              </>
            )}
          </FieldGroup>
          {!canSitePolicy && (
            <p className="text-xs text-muted-foreground">
              数据同步每 {spiderInterval} 分钟 · 日报发送：
              {emailSchedule || '—'}
            </p>
          )}
          <div>
            <Button onClick={() => void save()}>保存设置</Button>
          </div>
        </CardContent>
      </Card>
      ) : null}

      {canViewInvite ? (
      <Card id="org-invite" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-base">邀请加入</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground">邀请码</span>
            <code className="rounded bg-muted px-3 py-2 text-sm">{inviteCode || '—'}</code>
            <Button
              variant="secondary"
              size="sm"
              disabled={!inviteCode}
              onClick={() => {
                if (!inviteCode) return
                void navigator.clipboard.writeText(inviteCode).then(
                  () => toast.success('已复制邀请码'),
                  () => toast.error('复制失败，请手动选择复制'),
                )
              }}
            >
              复制邀请码
            </Button>
            {canRotateInvite ? (
              <ConfirmDialog
                title="更换团队邀请码？"
                description="更换后旧邀请码与旧邀请链接立即失效。"
                confirmLabel="更换"
                onConfirm={() =>
                  void rotateInvite(orgId).then((r) => {
                    if (r.success) {
                      setInviteCode(r.inviteCode || '')
                      toast.success('已更换邀请码')
                    } else toast.error(r.message)
                  })
                }
              >
                <Button variant="outline" size="sm">
                  更换邀请码
                </Button>
              </ConfirmDialog>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground">邀请链接</span>
            <code className="max-w-full truncate rounded bg-muted px-3 py-2 text-xs sm:text-sm">
              {inviteCode ? buildOrgInviteUrl(inviteCode) : '—'}
            </code>
            <Button
              size="sm"
              disabled={!inviteCode}
              onClick={() => {
                if (!inviteCode) return
                void navigator.clipboard.writeText(buildOrgInviteUrl(inviteCode)).then(
                  () => toast.success('已复制邀请链接'),
                  () => toast.error('复制失败，请手动选择复制'),
                )
              }}
            >
              复制邀请链接
            </Button>
          </div>
        </CardContent>
      </Card>
      ) : null}

      {canEditOrg ? (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">本域入口</CardTitle>
          <CardDescription>
            仅供现有成员直达本组织，不可用于邀请新人
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              id="domain-share-url"
              aria-label="本域入口链接"
              readOnly
              value={domainShareUrl}
              className="font-mono text-xs sm:text-sm"
              onFocus={(e) => e.target.select()}
            />
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              disabled={!domainShareUrl}
              onClick={copyDomainShareUrl}
            >
              <Link2Icon data-icon="inline-start" />
              复制链接
            </Button>
          </div>
        </CardContent>
      </Card>
      ) : null}

      {canReviewJoin ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">加入审批</CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/user?tab=join">去审批</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {canAddMember ? (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">邀请成员</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Input
              aria-label="搜索站内昵称或用户名"
              placeholder="搜索站内昵称或用户名"
              value={addSearch}
              onChange={(e) => setAddSearch(e.target.value)}
            />
            {addSearching && (
              <p className="text-xs text-muted-foreground">搜索中…</p>
            )}
            {addCandidates.map((c) => (
              <div
                key={c.userId}
                className="flex items-center justify-between rounded border px-3 py-2 text-sm"
              >
                <span>
                  {c.name}
                  {c.username ? (
                    <span className="ml-1 text-muted-foreground">@{c.username}</span>
                  ) : null}
                </span>
                <Button
                  size="sm"
                  onClick={() =>
                    void inviteOrgMember({ orgId, userId: c.userId }).then((r) => {
                      if (r.success) {
                        toast.success(r.message || '已发送邀请')
                        setAddSearch('')
                        setAddCandidates([])
                        void refreshSentInvites()
                      } else toast.error(r.message)
                    })
                  }
                >
                  邀请
                </Button>
              </div>
            ))}
          </div>

          <Separator />

          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">已发出</h4>
            {invitesLoading && (
              <p className="text-sm text-muted-foreground">加载中…</p>
            )}
            {!invitesLoading && sentInvites.length === 0 && (
              <p className="text-sm text-muted-foreground">暂无待同意的邀请</p>
            )}
            {sentInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded border px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  {inv.name || inv.username}
                  {inv.username ? (
                    <span className="ml-1 text-muted-foreground">@{inv.username}</span>
                  ) : null}
                </span>
                <ConfirmDialog
                  title="撤回这条邀请？"
                  confirmLabel="撤回"
                  onConfirm={() => void onCancelInvite(inv.id)}
                >
                  <Button variant="outline" size="sm">
                    撤回
                  </Button>
                </ConfirmDialog>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      ) : null}
    </PageShell>
  )
}
