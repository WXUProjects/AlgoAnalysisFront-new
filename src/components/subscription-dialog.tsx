import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  createOrder,
  getMyAiStatus,
  getMySubscription,
  getOrder,
  listPlans,
} from '@/api/subscription'
import { getRefreshStatus } from '@/api/spider'
import type {
  MyAiStatusRes,
  MySubscription,
  RefreshSpiderStatusRes,
  SubscriptionPlan,
} from '@shared/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { TableCell, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { MembershipPlansTable } from '@/components/membership-plans-table'
import { cn } from '@/lib/utils'

/** 支付回流轮询间隔 / 上限 */
const POLL_INTERVAL_MS = 3000
const POLL_MAX_MS = 120_000

/** 可选购月数（线性定价：月费 × 月数） */
const MONTH_OPTIONS = [1, 3, 6, 12] as const

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 支付成功后回调（刷新我的订阅） */
  onSubscribed?: () => void
}

export function SubscriptionDialog({ open, onOpenChange, onSubscribed }: Props) {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [mySub, setMySub] = useState<MySubscription | null>(null)
  /** 今日手动刷新做题记录状态（配额/剩余/生效同步间隔） */
  const [refreshStatus, setRefreshStatus] =
    useState<RefreshSpiderStatusRes | null>(null)
  /** 我的 AI 能力落地状态（AI 分析/日报实际权限） */
  const [myAiStatus, setMyAiStatus] = useState<MyAiStatusRes | null>(null)
  const [selected, setSelected] = useState<string>('plus')
  /** 购买月数（1/3/6/12） */
  const [months, setMonths] = useState(1)
  const [orderNo, setOrderNo] = useState('')
  const [payUrl, setPayUrl] = useState('')
  const [amountCents, setAmountCents] = useState(0)
  const [creating, setCreating] = useState(false)
  /** 手动点击「已经支付」查询中 */
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mountedRef = useRef(true)

  const stopPoll = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopPoll()
    }
  }, [stopPoll])

  // 打开时拉套餐 + 我的订阅 + 今日刷新状态 + AI 能力落地状态
  useEffect(() => {
    if (!open) return
    setError('')
    void (async () => {
      const [plansRes, myRes, statusRes, aiRes] = await Promise.all([
        listPlans(),
        getMySubscription(),
        getRefreshStatus(),
        getMyAiStatus(),
      ])
      if (!mountedRef.current) return
      if (plansRes.success && plansRes.data) setPlans(plansRes.data)
      if (myRes.success) setMySub(myRes.data)
      if (statusRes.success) setRefreshStatus(statusRes.data)
      if (aiRes.success) setMyAiStatus(aiRes.data)
      // 默认选中当前未订阅的第一个可购档（plus），月数重置为 1
      const buyable = plansRes.data?.filter((p) => p.enabled && p.priceCents > 0) ?? []
      if (buyable.length > 0) {
        setSelected(buyable[0].plan)
      }
      setMonths(1)
    })()
  }, [open])

  // 支付状态检查（轮询与「已经支付」手动查询共用）：
  // paid → 提示 + 刷新我的订阅 + 关闭，返回 true；未 paid 返回 false
  const checkPaid = useCallback(
    async (no: string): Promise<boolean> => {
      const res = await getOrder(no)
      if (!mountedRef.current) return false
      if (res.success && res.data?.status === 'paid') {
        stopPoll()
        toast.success('赞助成功，感谢支持！')
        onSubscribed?.()
        const myRes = await getMySubscription()
        if (mountedRef.current && myRes.success) setMySub(myRes.data)
        onOpenChange(false)
        return true
      }
      return false
    },
    [onOpenChange, onSubscribed, stopPoll],
  )

  // 支付回流轮询：paid → 完成；closed/超时 → 提示重新下单
  const startPoll = useCallback(
    (no: string) => {
      stopPoll()
      const startedAt = Date.now()
      pollRef.current = setInterval(async () => {
        if (await checkPaid(no)) return
        const res = await getOrder(no)
        if (!mountedRef.current) return
        if (res.success && (res.data?.status === 'closed' || Date.now() - startedAt > POLL_MAX_MS)) {
          stopPoll()
          setPayUrl('')
          setOrderNo('')
          toast.error('订单已过期，请重新下单')
        }
      }, POLL_INTERVAL_MS)
    },
    [checkPaid, stopPoll],
  )

  /** 「已经支付」手动查询：立即查一次订单状态，避免等待轮询 */
  async function handleAlreadyPaid() {
    if (!orderNo || checking) return
    setChecking(true)
    const paid = await checkPaid(orderNo)
    setChecking(false)
    if (!mountedRef.current || paid) return
    toast.info('还没检测到支付，请确认已完成付款后重试')
  }

  async function handlePay() {
    if (creating) return
    setCreating(true)
    setError('')
    const res = await createOrder(selected, months)
    setCreating(false)
    if (!mountedRef.current) return
    if (!res.success || !res.data) {
      // 未配置支付 / 下单失败：保留对比表并提示赞助方式
      setError(res.message || '下单失败，请稍后再试')
      return
    }
    setOrderNo(res.data.orderNo)
    setPayUrl(res.data.payUrl)
    setAmountCents(res.data.amountCents)
    // 跳转支付FM支付页（新窗口）
    if (res.data.payUrl) {
      window.open(res.data.payUrl, '_blank', 'noopener,noreferrer')
    }
    startPoll(res.data.orderNo)
  }

  const planOf = (plan: string) => plans.find((p) => p.plan === plan)

  /** 当前选中档位（对比表里的套餐模板） */
  const selectedPlan = planOf(selected)
  /** 应付总价（分）= 月价 × 月数 */
  const totalCents = (selectedPlan?.priceCents ?? 0) * months

  /** 档位叠加提示：Pro 有效时选 Plus → 排队；Plus 有效时选 Pro → 升级 */
  const stackingHint = mySub?.tier
    ? mySub.tier === 'pro' && selected === 'plus'
      ? `Plus 权益将在 Pro 到期后生效（当前 Pro 剩余 ${mySub.daysLeft} 天）`
      : mySub.tier === 'plus' && selected === 'pro'
        ? '升级 Pro 立即生效，当前 Plus 剩余天数将在 Pro 到期后继续使用'
        : ''
    : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[min(90vh,46rem)] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>会员赞助</DialogTitle>
        </DialogHeader>

        <MembershipPlansTable plans={plans}>
            {mySub?.tier || refreshStatus ? (
              <TableRow>
                <TableCell className="text-sm">当前状态</TableCell>
                <TableCell colSpan={3} className="text-center">
                  {mySub?.tier ? (
                    <>
                      <Badge variant={mySub.tier === 'pro' ? 'default' : 'secondary'}>
                        {mySub.tier === 'pro' ? 'Pro 会员' : 'Plus 会员'}
                      </Badge>
                      <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                        剩余 {mySub.daysLeft} 天
                      </span>
                      {mySub.pendingTier ? (
                        <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                          · {mySub.pendingTier === 'pro' ? 'Pro' : 'Plus'} 排队 {mySub.pendingDaysLeft} 天
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <Badge variant="secondary">免费版</Badge>
                  )}
                  {refreshStatus && refreshStatus.syncIntervalMin > 0 ? (
                    <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                      同步间隔 {refreshStatus.syncIntervalMin} 分钟
                    </span>
                  ) : null}
                  {refreshStatus && refreshStatus.limit > 0 ? (
                    <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                      今日剩余刷新 {refreshStatus.remaining}/{refreshStatus.limit} 次
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            ) : null}
        </MembershipPlansTable>

        {mySub?.tier && myAiStatus ? (
          <dl className="grid grid-cols-2 gap-2 rounded-lg border px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">AI 分析题目</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {myAiStatus.aiAnalyzeUnlimited
                  ? '不限量'
                  : myAiStatus.aiAnalyzeQuota > 0
                    ? `${myAiStatus.aiAnalyzeQuota} 题/月`
                    : '未开通'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">AI 日报</dt>
              <dd className="font-medium text-foreground">
                {myAiStatus.aiDailyEnabled ? '已开启' : '未开启'}
              </dd>
            </div>
          </dl>
        ) : null}

        {payUrl ? (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="text-center text-sm">
              <p className="font-medium">请在新页面完成付款</p>
              <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                ¥{(amountCents / 100).toFixed(2)} · 订单 {orderNo.slice(0, 12)}… · 支付后本页自动刷新
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="default"
                disabled={checking}
                onClick={() => void handleAlreadyPaid()}
              >
                {checking ? '查询中…' : '已经支付'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => window.open(payUrl, '_blank', 'noopener,noreferrer')}
              >
                重新打开支付页
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-3">
              <ToggleGroup
                type="single"
                variant="outline"
                value={selected}
                onValueChange={(v) => {
                  if (v) setSelected(v)
                }}
                aria-label="会员档位"
              >
                {plans
                  .filter((p) => p.enabled && p.priceCents > 0)
                  .map((p) => (
                    <ToggleGroupItem key={p.plan} value={p.plan} className="px-4 tabular-nums">
                      {p.plan === 'plus' ? 'Plus' : 'Pro'} · ¥{(p.priceCents / 100).toFixed(2)}/月
                    </ToggleGroupItem>
                  ))}
              </ToggleGroup>

              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={String(months)}
                onValueChange={(v) => {
                  if (v) setMonths(Number(v))
                }}
                aria-label="开通时长"
              >
                {MONTH_OPTIONS.map((m) => (
                  <ToggleGroupItem key={m} value={String(m)} className="px-3 tabular-nums">
                    {m} 个月
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              {stackingHint ? (
                <p className="rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-center text-xs leading-relaxed text-amber-800 dark:border-amber-400/30 dark:bg-amber-950/30 dark:text-amber-300">
                  {stackingHint}
                </p>
              ) : null}
            </div>
            {error ? (
              <p className={cn('text-center text-sm', 'text-destructive')}>{error}</p>
            ) : null}
            <Button type="button" disabled={creating} onClick={() => void handlePay()}>
              {creating ? '下单中…' : totalCents > 0 ? `去赞助 ¥${(totalCents / 100).toFixed(2)}` : '去赞助'}
            </Button>
          </>
        )}

        <p className="text-center text-xs text-muted-foreground">
          支付问题联系微信 <span className="font-medium text-foreground">srcenchen</span> · QQ 群{' '}
          <span className="font-medium tabular-nums text-foreground">925338346</span>
        </p>
      </DialogContent>
    </Dialog>
  )
}
