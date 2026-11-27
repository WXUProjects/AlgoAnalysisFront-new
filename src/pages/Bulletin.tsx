import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BookOpenIcon, ChevronRightIcon } from 'lucide-react'
import { toast } from 'sonner'
import { listBulletins } from '@/api/bulletin'
import type { BulletinInfo } from '@shared/api'
import { MarkdownDialog } from '@/components/markdown-dialog'
import { PageShell } from '@/components/page-shell'
import { Pagination } from '@/components/pagination'
import { useListQueryState } from '@/hooks/use-list-query-state'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const DEFAULT_PAGE_SIZE = 10

function isSiteBulletin(item: BulletinInfo) {
  return !item.scope || item.scope === 'site'
}

export function Bulletin() {
  const [searchParams, setSearchParams] = useSearchParams()
  const expandId = Number(searchParams.get('expand') || 0)
  const { page, pageSize, setPage, setPageSize } = useListQueryState({
    defaultPageSize: DEFAULT_PAGE_SIZE,
  })
  const [total, setTotal] = useState(0)
  const [list, setList] = useState<BulletinInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState<BulletinInfo | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true)
      const res = await listBulletins(page, pageSize)
      if (cancelled) return
      setLoading(false)
      if (!res.success || !res.data) {
        setList([])
        setTotal(0)
        toast.error(res.message || '公告没加载出来，过会儿再试')
        return
      }
      setList(res.data.list)
      setTotal(res.data.total)
    })()
    return () => {
      cancelled = true
    }
  }, [page, pageSize])

  useEffect(() => {
    if (!expandId || !list.length) return
    const hit = list.find((b) => b.id === expandId)
    if (hit) setActive(hit)
  }, [expandId, list])

  function openItem(item: BulletinInfo) {
    setActive(item)
    const next = new URLSearchParams(searchParams)
    next.set('expand', String(item.id))
    setSearchParams(next, { replace: true })
  }

  function handleOpenChange(open: boolean) {
    if (open) return
    setActive(null)
    const next = new URLSearchParams(searchParams)
    next.delete('expand')
    setSearchParams(next, { replace: true })
  }

  return (
    <PageShell>
      <div className="flex flex-col gap-3">
        {loading &&
          Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        {!loading && !list.length && (
          <Empty className="rounded-xl border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BookOpenIcon />
              </EmptyMedia>
              <EmptyTitle>暂无公告</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        {list.map((item) => {
          const site = isSiteBulletin(item)
          return (
            <Card
              key={item.id}
              role="button"
              tabIndex={0}
              className={cn(
                'cursor-pointer gap-2 py-3 transition-[background-color,box-shadow] duration-150 ease-out hover:bg-muted/40 hover:shadow-sm',
                site && 'border-primary/30 bg-primary/5',
              )}
              onClick={() => openItem(item)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  openItem(item)
                }
              }}
            >
              <CardHeader className="flex flex-row items-center justify-between gap-3 px-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {site ? (
                      <Badge>站点公告</Badge>
                    ) : (
                      <Badge variant="secondary">组织公告</Badge>
                    )}
                    {item.isPinned && <Badge variant="outline">置顶</Badge>}
                    <CardTitle className="text-base">{item.title}</CardTitle>
                  </div>
                  <CardDescription>
                    {item.authorName || '匿名'} · {formatTime(item.createdAt)}
                  </CardDescription>
                </div>
                <ChevronRightIcon
                  className="size-4 shrink-0 text-muted-foreground/60"
                  aria-hidden="true"
                />
              </CardHeader>
            </Card>
          )
        })}
      </div>
      <Pagination
        page={page}
        total={total}
        pageSize={pageSize}
        onChange={setPage}
        onPageSizeChange={setPageSize}
        disabled={loading}
      />

      <MarkdownDialog
        open={!!active}
        onOpenChange={handleOpenChange}
        title={active?.title}
        description={
          active
            ? `${isSiteBulletin(active) ? '站点公告 · ' : '组织公告 · '}${active.authorName || '匿名'} · ${formatTime(active.createdAt)}`
            : undefined
        }
        content={active?.content || ''}
        mode="auto"
      />
    </PageShell>
  )
}
