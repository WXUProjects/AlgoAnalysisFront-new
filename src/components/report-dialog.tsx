import { useState } from 'react'
import { CheckIcon, FlagIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

const MAX_DETAIL = 500

const PRESET_REASONS = [
  { value: 'spam', label: '垃圾广告 / 引流' },
  { value: 'abuse', label: '人身攻击或不友善' },
  { value: 'illegal', label: '违法违规内容' },
  { value: 'plagiarism', label: '抄袭 / 侵权' },
  { value: 'other', label: '其他问题' },
] as const

type PresetValue = (typeof PRESET_REASONS)[number]['value']

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 被举报的内容形态，用于标题与文案（如「博客」「题解」「评论」） */
  targetLabel?: string
  /** 提交举报；返回后端结果，弹窗负责 toast 与关闭 */
  onSubmit: (reason: string) => Promise<{ success: boolean; message?: string }>
}

/**
 * 举报弹窗（博客 / 题解 / 评论通用）：原因选项 + 可选补充说明。
 */
export function ReportDialog({
  open,
  onOpenChange,
  targetLabel = '内容',
  onSubmit,
}: Props) {
  const [preset, setPreset] = useState<PresetValue>('spam')
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)

  const needDetail = preset === 'other'
  const canSubmit = !sending && (!needDetail || detail.trim().length > 0)

  function reset() {
    setPreset('spam')
    setDetail('')
  }

  async function submit() {
    const label = PRESET_REASONS.find((r) => r.value === preset)?.label ?? '其他'
    const extra = detail.trim()
    const reason = needDetail ? extra : extra ? `${label}：${extra}` : label
    if (!reason) {
      toast.error('请说明举报原因')
      return
    }
    setSending(true)
    const res = await onSubmit(reason)
    setSending(false)
    if (!res.success) {
      toast.error(res.message || '没提交上，过会儿再试')
      return
    }
    toast.success(res.message || '已收到举报，我们会尽快处理')
    reset()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FlagIcon className="size-4 text-destructive" aria-hidden="true" />
            举报这条{targetLabel}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <ToggleGroup
            type="single"
            orientation="vertical"
            value={preset}
            onValueChange={(v) => {
              if (v) setPreset(v as PresetValue)
            }}
            aria-label="举报原因"
            className="flex w-full flex-col gap-1.5"
          >
            {PRESET_REASONS.map((r) => {
              const selected = preset === r.value
              return (
                <ToggleGroupItem
                  key={r.value}
                  value={r.value}
                  className={cn(
                    'h-auto w-full justify-between rounded-lg border px-3 py-2 text-left text-sm font-medium',
                    selected
                      ? 'border-primary/60 bg-primary/5 text-foreground'
                      : 'border-border',
                  )}
                >
                  <span>{r.label}</span>
                  <CheckIcon
                    aria-hidden="true"
                    className={cn(
                      'size-4 shrink-0 text-primary transition-opacity',
                      selected ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
          <div className="flex flex-col gap-1">
            <Textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder={
                needDetail ? '请说明具体情况…' : '补充说明（可选）…'
              }
              aria-label="补充说明"
              maxLength={MAX_DETAIL}
              rows={3}
            />
            {detail.length > 0 ? (
              <span className="self-end text-xs tabular-nums text-muted-foreground">
                {detail.length}/{MAX_DETAIL}
              </span>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={() => void submit()}
          >
            {sending ? '提交中…' : '提交举报'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
