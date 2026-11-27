import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { EmergencyInfo } from '@shared/api'
import { listActiveEmergencies } from '@/api/emergency'
import {
  getEmergencyAckMaxId,
  setEmergencyAckMaxId,
} from '@/lib/emergency-ack'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

// 弹窗打开时才加载 Markdown 渲染链（katex/marked），避免链入首屏入口 chunk
const MarkdownBody = lazy(() =>
  import('@/components/markdown-body').then((m) => ({
    default: m.MarkdownBody,
  })),
)

/**
 * 全站紧急弹窗：拉取生效通知，过滤本地已确认 id，逐条展示后「我知道了」。
 */
export function EmergencyDialogHost() {
  const [queue, setQueue] = useState<EmergencyInfo[]>([])
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    const res = await listActiveEmergencies()
    if (!res.success || !res.data?.length) {
      setQueue([])
      setOpen(false)
      return
    }
    const ack = getEmergencyAckMaxId()
    const pending = res.data.filter((n) => n.id > ack)
    if (!pending.length) {
      setQueue([])
      setOpen(false)
      return
    }
    setQueue(pending)
    setIndex(0)
    setOpen(true)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const current = queue[index]
  const isLast = index >= queue.length - 1
  const progress =
    queue.length > 1 ? `${index + 1} / ${queue.length}` : undefined

  function handleNext() {
    if (!isLast) {
      setIndex((i) => i + 1)
      return
    }
    const maxId = Math.max(...queue.map((n) => n.id))
    setEmergencyAckMaxId(maxId)
    setOpen(false)
    setQueue([])
  }

  function onOpenChange(next: boolean) {
    setOpen(next)
  }

  if (!current) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton
        className="flex max-h-[min(90vh,880px)] w-full max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg md:max-w-xl"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
          <DialogTitle className="text-base leading-snug sm:text-lg">
            {current.title || '重要通知'}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          <Suspense
            fallback={
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            }
          >
            <MarkdownBody
              content={current.content}
              mode="auto"
              className="text-sm"
            />
          </Suspense>
        </div>
        <DialogFooter className="shrink-0 flex-row items-center justify-between border-t px-5 py-3">
          {progress ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              {progress}
            </span>
          ) : (
            <span />
          )}
          <Button type="button" onClick={handleNext}>
            {isLast ? '我知道了' : '下一条'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
