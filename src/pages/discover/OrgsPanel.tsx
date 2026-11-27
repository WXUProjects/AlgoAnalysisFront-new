import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Building2Icon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { discoverOrgs, joinOrg } from '@/api/org'
import type { OrgDiscoverItem } from '@shared/api'
import { Pagination } from '@/components/pagination'
import { useListQueryState } from '@/hooks/use-list-query-state'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'

const DEFAULT_PAGE_SIZE = 20

export function OrgsPanel({
  isLogin,
  switchOrg,
  refreshOrgs,
}: {
  isLogin: boolean
  switchOrg: (orgId: number) => Promise<{ success: boolean; message: string }>
  refreshOrgs: () => Promise<unknown>
}) {
  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  const { page, pageSize, setPage, setPageSize } = useListQueryState({
    pageKey: 'opage',
    pageSizeKey: 'opageSize',
    defaultPageSize: DEFAULT_PAGE_SIZE,
  })
  const [list, setList] = useState<OrgDiscoverItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [joinTarget, setJoinTarget] = useState<OrgDiscoverItem | null>(null)
  const [inviteCode, setInviteCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [joining, setJoining] = useState(false)
  const [switching, setSwitching] = useState(0)

  const reload = useCallback(async () => {
    setLoading(true)
    const res = await discoverOrgs({ page, pageSize, q })
    setLoading(false)
    if (!res.success) {
      toast.error(res.message || '组织列表没加载出来，过会儿再试')
      setList([])
      setTotal(0)
      return
    }
    setList(res.list)
    setTotal(res.total)
  }, [page, pageSize, q])

  useEffect(() => {
    void reload()
  }, [reload])

  async function handleSwitch(org: OrgDiscoverItem) {
    setSwitching(org.id)
    const res = await switchOrg(org.id)
    setSwitching(0)
    if (!res.success) {
      toast.error(res.message || '没切过去，过会儿再试')
      return
    }
    toast.success(`切到「${org.name}」啦`)
    await refreshOrgs()
    void reload()
  }

  async function handleJoin() {
    if (!joinTarget) return
    if (!inviteCode.trim()) {
      toast.error('邀请码要填哦')
      return
    }
    if (!displayName.trim()) {
      toast.error('组织里的名字要填哦')
      return
    }
    setJoining(true)
    const res = await joinOrg(inviteCode.trim(), displayName.trim())
    setJoining(false)
    if (!res.success) {
      toast.error(res.message || '没加进去，过会儿再试')
      return
    }
    toast.success(res.message || '已提交加入申请')
    setJoinTarget(null)
    setInviteCode('')
    setDisplayName('')
    await refreshOrgs()
    void reload()
  }

  function runOrgSearch(e?: FormEvent) {
    e?.preventDefault()
    setPage(1)
    setQ(qInput.trim())
  }

  return (
    <>
      <Card data-discover-orgs-panel="" className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <form
            className="flex flex-1 flex-wrap items-center gap-2"
            onSubmit={runOrgSearch}
          >
            <Input
              className="w-40 sm:w-52"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="筛选组织名称"
              aria-label="筛选组织名称"
            />
            <Button type="submit" size="sm" variant="outline">
              <SearchIcon data-icon="inline-start" />
              筛选
            </Button>
          </form>
          {!isLogin ? (
            <Button asChild size="sm">
              <Link to="/login">登录</Link>
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="p-4">
          {/* 中栏固定宽度内最多两列，避免撑破三栏布局 */}
          <div className="grid gap-3 sm:grid-cols-2">
            {loading &&
              Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-36 w-full rounded-xl" />
              ))}
            {!loading &&
              list.map((o) => (
                <Card key={o.id} className="gap-3 py-4 shadow-none">
                  <CardHeader className="flex flex-row items-start gap-3 px-4">
                    <Avatar className="size-12 rounded-lg bg-muted">
                      <AvatarImage
                        src={o.brandLogo || undefined}
                        alt=""
                        className="object-contain p-1"
                      />
                      <AvatarFallback className="rounded-lg">
                        <Building2Icon className="size-5 opacity-60" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <CardTitle className="truncate text-base">
                          {o.name}
                        </CardTitle>
                        {o.isCurrent ? (
                          <Badge variant="default" className="shrink-0">
                            当前
                          </Badge>
                        ) : null}
                      </div>
                      <CardDescription className="mt-1">
                        {o.memberCount} 人
                      </CardDescription>
                    </div>
                  </CardHeader>
                  {isLogin ? (
                    <CardFooter className="px-4">
                      {o.isMember ? (
                        <Button
                          type="button"
                          size="sm"
                          variant={o.isCurrent ? 'secondary' : 'default'}
                          disabled={o.isCurrent || switching === o.id}
                          onClick={() => void handleSwitch(o)}
                        >
                          {switching === o.id ? (
                            <Spinner data-icon="inline-start" />
                          ) : null}
                          {o.isCurrent ? '当前组织' : '切换到此组织'}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setJoinTarget(o)
                            setInviteCode('')
                            setDisplayName('')
                          }}
                        >
                          加入
                        </Button>
                      )}
                    </CardFooter>
                  ) : null}
                </Card>
              ))}
            {!loading && !list.length && (
              <div className="col-span-full">
                <Empty className="border-0 py-10 md:py-12">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Building2Icon />
                    </EmptyMedia>
                    <EmptyTitle>
                      {q ? '没有匹配的组织' : '暂时还没有组织'}
                    </EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </div>
            )}
          </div>
        </CardContent>
        {total > pageSize && (
          <CardFooter className="border-t py-3">
            <Pagination
              page={page}
              total={total}
              pageSize={pageSize}
              onChange={setPage}
              onPageSizeChange={setPageSize}
              disabled={loading}
            />
          </CardFooter>
        )}
      </Card>

      <Dialog
        open={Boolean(joinTarget)}
        onOpenChange={(open) => {
          if (!open) setJoinTarget(null)
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>加入「{joinTarget?.name}」</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="join-code">团队邀请码</FieldLabel>
              <Input
                id="join-code"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="邀请码"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="join-name">组织内名称</FieldLabel>
              <Input
                id="join-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="在组织里显示的名字"
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setJoinTarget(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={joining}
              onClick={() => void handleJoin()}
            >
              {joining ? <Spinner data-icon="inline-start" /> : null}
              确认加入
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
