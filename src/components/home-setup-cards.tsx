import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2Icon,
  CheckCircle2Icon,
  LinkIcon,
  ListChecksIcon,
  SparklesIcon,
  UsersIcon,
  XIcon,
} from 'lucide-react'
import { getProfileById } from '@/api/profile'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { OrgRole } from '@/lib/roles'

function storageKey(parts: Array<string | number>) {
  return `goalgo:setup:${parts.join(':')}`
}

function readDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeDismissed(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    /* ignore */
  }
}

/**
 * 首页快捷待办：绑 OJ / 加入组织 / 教练快捷入口。
 */
export function HomeSetupCards() {
  const { isLogin, user, orgs, currentOrg, isCoach, isCaptain, isOrgAdmin } = useAuth()
  const [spidersLen, setSpidersLen] = useState<number | null>(null)
  const [tick, setTick] = useState(0)

  const uid = user?.userId || 0

  useEffect(() => {
    if (!isLogin || !uid) return
    let cancelled = false
    void getProfileById(uid).then((res) => {
      if (cancelled || !res.success || !res.data) return
      setSpidersLen(res.data.spiders?.length ?? 0)
    })
    return () => {
      cancelled = true
    }
  }, [isLogin, uid])

  const onlyPublic =
    isLogin &&
    (orgs || []).filter((o) => !o.isSystem).length === 0

  const isStaff =
    isOrgAdmin ||
    isCoach ||
    isCaptain ||
    currentOrg?.myRole === OrgRole.OrgAdmin ||
    currentOrg?.myRole === OrgRole.Coach ||
    currentOrg?.myRole === OrgRole.GroupLeader ||
    currentOrg?.myRole === OrgRole.Captain

  const nonSystemOrg =
    currentOrg && !currentOrg.isSystem && (currentOrg.id || 0) > 0

  const bindKey = storageKey(['bind-oj', uid])
  const joinKey = storageKey(['join-org', uid])
  const coachKey = storageKey(['coach', uid, currentOrg?.id || 0])

  const showBind =
    isLogin &&
    spidersLen === 0 &&
    !readDismissed(bindKey)
  const showJoin = isLogin && onlyPublic && !readDismissed(joinKey)
  const showCoach =
    isLogin &&
    isStaff &&
    nonSystemOrg &&
    !readDismissed(coachKey)

  void tick

  if (!isLogin) return null
  if (!showBind && !showJoin && !showCoach) return null

  return (
    <div className="flex flex-col gap-3">
      {showBind ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed bg-card px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <LinkIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>绑定 OJ 账号</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button asChild size="sm">
              <Link to="/change-profile?focus=oj">去绑定</Link>
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="关闭绑定 OJ 提示"
              onClick={() => {
                writeDismissed(bindKey)
                setTick((t) => t + 1)
              }}
            >
              <XIcon />
            </Button>
          </div>
        </div>
      ) : null}

      {showJoin ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed bg-card px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Building2Icon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>加入校队 / 组织</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button asChild size="sm">
              <Link to="/org">输入邀请码</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/discover?tab=orgs">浏览组织</Link>
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="关闭加入组织提示"
              onClick={() => {
                writeDismissed(joinKey)
                setTick((t) => t + 1)
              }}
            >
              <XIcon />
            </Button>
          </div>
        </div>
      ) : null}

      {showCoach ? (
        <Card className="gap-3 py-4 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-2 px-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ListChecksIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              {currentOrg?.name || '组织'} · 快捷管理
            </CardTitle>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="关闭快捷管理"
              onClick={() => {
                writeDismissed(coachKey)
                setTick((t) => t + 1)
              }}
            >
              <XIcon />
            </Button>
          </CardHeader>
          <CardContent className="grid gap-2 px-4 sm:grid-cols-2 lg:grid-cols-4">
            <ChecklistLink
              to="/admin/org"
              icon={<UsersIcon data-icon="inline-start" />}
              title="邀请与审批"
            />
            <ChecklistLink
              to="/admin/statistics"
              icon={<SparklesIcon data-icon="inline-start" />}
              title="队况与训练报告"
            />
            <ChecklistLink
              to="/admin/user"
              icon={<CheckCircle2Icon data-icon="inline-start" />}
              title="成员与分组"
            />
            <ChecklistLink
              to="/admin/bulletin"
              icon={<ListChecksIcon data-icon="inline-start" />}
              title="发布组织公告"
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

function ChecklistLink({
  to,
  icon,
  title,
}: {
  to: string
  icon: ReactNode
  title: string
}) {
  return (
    <Button
      asChild
      variant="outline"
      size="sm"
      className="justify-start font-normal"
    >
      <Link to={to}>
        {icon}
        <span>{title}</span>
      </Link>
    </Button>
  )
}
