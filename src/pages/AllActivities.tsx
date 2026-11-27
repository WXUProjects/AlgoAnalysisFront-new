import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ActivityIcon } from 'lucide-react'
import { toast } from 'sonner'
import { getProfileById } from '@/api/profile'
import { getSubmitLogs } from '@/api/submitLog'
import type { SubmitLogItem } from '@shared/api'
import { useAuth } from '@/auth/AuthContext'
import { PageShell } from '@/components/page-shell'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
} from '@/components/ui/card'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { num } from '@/lib/http'
import {
  SubmitLogRow,
  SubmitLogRowSkeleton,
} from '@/pages/discover/SubmitLogRow'

const FEED_LIMIT = 15

/**
 * 个人/组织提交动态列表（旧版样式）。
 * 资料页「查看所有动态」走这里，不复用发现页三栏布局。
 */
export function AllActivities() {
  const { isLogin, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const idParam = searchParams.get('id')
  const followingOnly = searchParams.get('following') === '1'
  const userId = idParam ? Number(idParam) : -1
  const userMode = userId > 0

  const [items, setItems] = useState<SubmitLogItem[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const [titleName, setTitleName] = useState('')
  const loadingRef = useRef(false)
  const cursorRef = useRef<number | string>(-1)
  /** 请求序号：reset（切范围）立即发新请求，旧响应按序号丢弃 */
  const requestSeq = useRef(0)

  const feedScope = userMode
    ? 'mine'
    : followingOnly
      ? 'following'
      : 'org'

  const loadMore = useCallback(
    async (reset = false) => {
      // 仅「加载更多」用布尔锁防重复点击；reset 不被在途请求拦住
      if (!reset && loadingRef.current) return
      if (followingOnly && !isLogin) {
        toast.error('登录后才能看关注动态')
        return
      }
      const seq = ++requestSeq.current
      loadingRef.current = true
      setLoading(true)
      const nextCursor = reset ? -1 : cursorRef.current
      const res = await getSubmitLogs({
        userId: userMode ? userId : -1,
        cursor: nextCursor,
        limit: FEED_LIMIT,
        followingOnly: !userMode && followingOnly,
      })
      // 已有更新的请求（如切范围）在途/完成：丢弃本次旧响应
      if (seq !== requestSeq.current) return
      loadingRef.current = false
      setLoading(false)
      if (!res.success || !res.data) {
        if (reset) {
          setItems([])
          setHasMore(false)
        }
        toast.error(res.message || '动态没加载出来，过会儿再试')
        return
      }
      const list = res.data
      setItems((prev) => (reset ? list : [...prev, ...list]))
      if (list.length === 0) {
        setHasMore(false)
      } else if (list.length >= FEED_LIMIT) {
        setHasMore(true)
      } else {
        setHasMore(false)
      }
      if (list.length) {
        cursorRef.current = num(list[list.length - 1].time, -1)
      }
    },
    [userId, userMode, followingOnly, isLogin],
  )

  useEffect(() => {
    setItems([])
    cursorRef.current = -1
    setHasMore(true)
    void loadMore(true)
  }, [loadMore])

  useEffect(() => {
    if (!userMode) {
      setTitleName('')
      return
    }
    void getProfileById(userId).then((res) => {
      if (res.success && res.data) setTitleName(res.data.name || res.data.username)
    })
  }, [userMode, userId])

  function setFeedScope(scope: string) {
    if (!scope) return
    if (scope === 'org') {
      setSearchParams({})
      return
    }
    if (scope === 'following') {
      setSearchParams({ following: '1' })
      return
    }
    if (scope === 'mine' && user) {
      setSearchParams({ id: String(user.userId) })
    }
  }

  const heading = userMode
    ? `${titleName || '用户'} 的提交动态`
    : '提交动态'

  return (
    <PageShell className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ActivityIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <h1 className="truncate text-xl font-semibold tracking-tight">{heading}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!userMode || (user && userId === user.userId) ? (
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={feedScope}
              onValueChange={setFeedScope}
            >
              <ToggleGroupItem value="org">组织动态</ToggleGroupItem>
              {isLogin ? (
                <ToggleGroupItem value="following">仅关注</ToggleGroupItem>
              ) : null}
              {isLogin && user ? (
                <ToggleGroupItem value="mine">我的</ToggleGroupItem>
              ) : null}
            </ToggleGroup>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSearchParams({})}
            >
              返回组织动态
            </Button>
          )}
          {userMode ? (
            <Button type="button" size="sm" variant="outline" asChild>
              <Link to={`/profile?id=${userId}`}>返回资料</Link>
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="flex flex-col divide-y p-0">
          {!items.length &&
            loading &&
            Array.from({ length: 5 }).map((_, i) => (
              <SubmitLogRowSkeleton key={i} />
            ))}
          {!items.length && !loading && (
            <Empty className="border-0 py-10 md:py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ActivityIcon />
                </EmptyMedia>
                <EmptyTitle>暂无动态</EmptyTitle>
              </EmptyHeader>
              {followingOnly ? (
                <EmptyContent>
                  <Button type="button" size="sm" variant="outline" asChild>
                    <Link to="/social?tab=search">去关注用户</Link>
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          )}
          {items.map((item) => (
            <SubmitLogRow key={`${item.id}-${item.submitId}`} item={item} />
          ))}
        </CardContent>
        {hasMore && (
          <CardFooter className="justify-center border-t py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void loadMore(false)}
            >
              {loading ? <Spinner data-icon="inline-start" /> : null}
              加载更多
            </Button>
          </CardFooter>
        )}
      </Card>
    </PageShell>
  )
}
