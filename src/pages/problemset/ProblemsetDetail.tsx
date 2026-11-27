import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  BookmarkIcon,
  GripVerticalIcon,
  HeartIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
  TagsIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  addProblemToSet,
  deleteProblemset,
  getProblemset,
  removeProblemFromSet,
  reorderProblemsetItems,
  toggleProblemsetFavorite,
  toggleProblemsetLike,
  unlockProblemset,
  updateProblemset,
} from '@/api/problemset'
import { listProblems } from '@/api/problem'
import {
  formatRecognizedProblemLine,
  type RecognizedProblem,
  waitForProblemRecognized,
  watchProblemInBackground,
} from '@/lib/add-problem-confirm'
import { useAuth } from '@/auth/AuthContext'
import { PageShell } from '@/components/page-shell'
import { StatusBadge } from '@/components/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
  EmptyTitle,
} from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type {
  ProblemInfo,
  ProblemsetInfo,
  ProblemsetItemInfo,
  ProblemsetVisibility,
} from '@shared/api'
import { useDocumentMeta } from '@/hooks/use-document-meta'
import { clipMetaText } from '@/lib/document-meta'
import { safeLocalStorage, safeSessionStorage } from '@/lib/safe-storage'
import { cn } from '@/lib/utils'

const unlockKey = (id: string | number) => `ps_unlock_${id}`
/** 题单列表是否展示标签（本地偏好，默认开启） */
const SHOW_TAGS_PREF_KEY = 'ps_show_tags'

const visLabel: Record<string, string> = {
  public: '公开',
  private: '私有',
  password: '需密码',
}

function readShowTagsPref(): boolean {
  const v = safeLocalStorage.get(SHOW_TAGS_PREF_KEY)
  if (v === null) return true
  return v !== '0' && v !== 'false'
}

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) {
    return arr
  }
  const next = arr.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function ProblemsetDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isLogin } = useAuth()
  const [set, setSet] = useState<ProblemsetInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [locked, setLocked] = useState(false)
  const [password, setPassword] = useState('')
  const [unlocking, setUnlocking] = useState(false)
  /** 竞态守卫：丢弃过期的题单详情响应 */
  const loadRequestId = useRef(0)
  /** 静默刷新节流：防止 visibilitychange 与轮询在切回瞬间重复请求 */
  const lastSilentRefreshAt = useRef(0)

  useDocumentMeta(
    set
      ? {
          title: `${set.title || '题单'} - GoAlgo`,
          description: clipMetaText(
            set.description ||
              `${set.ownerName || '选手'} 的题单${
                set.itemCount ? ` · ${set.itemCount} 道题` : ''
              }`,
          ),
          url: `/problemset/${set.id}`,
          type: 'website',
          siteName: 'GoAlgo',
        }
      : null,
  )

  const [addOpen, setAddOpen] = useState(false)
  const [addMode, setAddMode] = useState<'bank' | 'url'>('bank')
  const [url, setUrl] = useState('')
  const [bankQ, setBankQ] = useState('')
  const [bankHits, setBankHits] = useState<ProblemInfo[]>([])
  const [bankSearched, setBankSearched] = useState(false)
  const [adding, setAdding] = useState(false)
  const [urlPhase, setUrlPhase] = useState<'idle' | 'recognizing' | 'confirm' | 'failed'>(
    'idle',
  )
  const [recognized, setRecognized] = useState<RecognizedProblem | null>(null)
  const [urlFailMsg, setUrlFailMsg] = useState('')
  const bgWatchStop = useRef<(() => void) | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editVis, setEditVis] = useState<ProblemsetVisibility>('private')
  const [editPw, setEditPw] = useState('')
  const [saving, setSaving] = useState(false)
  /** 待确认移除的题目（单条或批量） */
  const [removePlan, setRemovePlan] = useState<
    { problemId: number; title: string }[] | null
  >(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busyConfirm, setBusyConfirm] = useState(false)
  const [reordering, setReordering] = useState(false)
  const dragFrom = useRef<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  /** 所有者多选：按 problemId 勾选，用于批量移除 */
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set())
  /** 是否在列表中展示题目标签（有标签时右上角可关） */
  const [showTags, setShowTags] = useState(readShowTagsPref)

  function handleShowTagsChange(on: boolean) {
    setShowTags(on)
    safeLocalStorage.set(SHOW_TAGS_PREF_KEY, on ? '1' : '0')
  }

  useEffect(() => {
    return () => {
      bgWatchStop.current?.()
      bgWatchStop.current = null
    }
  }, [])

  function resetUrlAdd() {
    setUrl('')
    setAdding(false)
    setUrlPhase('idle')
    setRecognized(null)
    setUrlFailMsg('')
  }

  function openManualAdd(srcUrl?: string) {
    if (!set) return
    const q = srcUrl?.trim() ? `?url=${encodeURIComponent(srcUrl.trim())}` : ''
    setAddOpen(false)
    resetUrlAdd()
    navigate(`/problemset/${set.id}/add-problem${q}`)
  }

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!id) return
    const rid = ++loadRequestId.current
    if (!opts?.silent) setLoading(true)
    const token = safeSessionStorage.get(unlockKey(id)) || undefined
    const res = await getProblemset(id, token)
    // 快速切换题单时丢弃旧响应，避免旧数据覆盖新题单
    if (rid !== loadRequestId.current) return
    if (res.success && res.data) {
      setSet(res.data)
      setLocked(false)
    } else if (res.data?.locked || res.message?.includes('密码')) {
      setSet(res.data)
      setLocked(true)
    } else if (opts?.silent) {
      // 静默刷新失败：保留已有数据，不打扰用户
      return
    } else {
      setSet(null)
      if (res.message) toast.error(res.message)
    }
    setLoading(false)
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  // 已登录时：从其他标签页/窗口切回本页时静默刷新一次 userStatus
  useEffect(() => {
    if (!isLogin) return
    const onVis = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - (lastSilentRefreshAt.current || 0) < 5000) return
      lastSilentRefreshAt.current = now
      void load({ silent: true })
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [isLogin, load])

  // 题单切换 / 列表刷新后清掉勾选，避免指向已不存在的题
  useEffect(() => {
    setSelectedIds(new Set())
  }, [id, set?.id, set?.items?.length])

  async function handleUnlock() {
    if (!id || !password.trim()) {
      toast.error('密码要填哦')
      return
    }
    setUnlocking(true)
    const res = await unlockProblemset(Number(id), password.trim())
    setUnlocking(false)
    if (!res.success || !res.data) {
      toast.error(res.message || '密码错误')
      return
    }
    safeSessionStorage.set(unlockKey(id), res.data.unlockToken)
    setPassword('')
    toast.success('已解锁')
    void load()
  }

  async function handleLike() {
    if (!set) return
    if (!isLogin) {
      toast.message('登录后就能点赞啦')
      navigate('/login')
      return
    }
    const res = await toggleProblemsetLike(set.id)
    if (!res.success || !res.data) {
      toast.error(res.message || '操作失败')
      return
    }
    setSet({ ...set, liked: res.data.liked, likeCount: res.data.likeCount })
  }

  async function handleFavorite() {
    if (!set) return
    if (!isLogin) {
      toast.message('登录后就能收藏题单啦')
      navigate('/login')
      return
    }
    if (set.isSystem || set.visibility !== 'public') {
      toast.error('公开题单才能收藏哦')
      return
    }
    const res = await toggleProblemsetFavorite(set.id)
    if (!res.success || !res.data) {
      toast.error(res.message || '操作失败')
      return
    }
    setSet({ ...set, favorited: res.data.favorited })
    toast.success(res.data.favorited ? '已收藏' : '已取消收藏')
  }

  function requestRemove(problemId: number, title: string) {
    setRemovePlan([{ problemId, title }])
  }

  function requestBatchRemove() {
    if (!set?.isOwner || selectedIds.size === 0) return
    const plan = (set.items || [])
      .filter((it) => selectedIds.has(it.problemId))
      .map((it) => ({
        problemId: it.problemId,
        title: it.title || String(it.problemId),
      }))
    if (plan.length === 0) {
      toast.message('先勾选要移除的题目')
      return
    }
    setRemovePlan(plan)
  }

  function toggleSelected(problemId: number, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(problemId)
      else next.delete(problemId)
      return next
    })
  }

  function toggleSelectAll(checked: boolean) {
    if (!set) return
    if (!checked) {
      setSelectedIds(new Set())
      return
    }
    setSelectedIds(
      new Set((set.items || []).map((it) => it.problemId).filter((pid) => pid > 0)),
    )
  }

  async function confirmRemove() {
    if (!set || !removePlan || removePlan.length === 0) return
    setBusyConfirm(true)
    const setId = set.id
    let ok = 0
    let fail = 0
    let lastErr = ''
    // 并发移除；单条失败不影响其他条目
    const results = await Promise.allSettled(
      removePlan.map((item) => removeProblemFromSet(setId, item.problemId)),
    )
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.success) ok++
      else {
        fail++
        lastErr =
          (r.status === 'fulfilled' ? r.value.message : '') || '没移除成'
      }
    }
    setBusyConfirm(false)
    if (ok === 0) {
      toast.error(lastErr || '没移除成')
      return
    }
    if (fail > 0) {
      toast.message(`已移除 ${ok} 题，另有 ${fail} 题没移除掉`)
    } else {
      toast.success(ok === 1 ? '已移除' : `已移除 ${ok} 题`)
    }
    setRemovePlan(null)
    setSelectedIds(new Set())
    void load()
  }

  async function commitOrder(next: ProblemsetItemInfo[]) {
    if (!set) return
    const setId = set.id
    const prev = set.items || []
    setSet((cur) => (cur ? { ...cur, items: next } : cur))
    setReordering(true)
    const res = await reorderProblemsetItems(
      setId,
      next.map((x) => x.id),
    )
    setReordering(false)
    if (!res.success) {
      setSet((cur) => (cur ? { ...cur, items: prev } : cur))
      toast.error(res.message || '排序没保存上，过会儿再试')
      return
    }
    setSet((cur) =>
      cur
        ? {
            ...cur,
            items: next.map((item, i) => ({ ...item, sortOrder: i })),
          }
        : cur,
    )
  }

  function onDragStart(index: number) {
    dragFrom.current = index
  }

  function onDragOver(e: DragEvent, index: number) {
    e.preventDefault()
    if (dragOver !== index) setDragOver(index)
  }

  function onDragLeave(index: number) {
    if (dragOver === index) setDragOver(null)
  }

  function onDrop(index: number) {
    if (!set?.isOwner) return
    const from = dragFrom.current
    dragFrom.current = null
    setDragOver(null)
    if (from == null || from === index) return
    const next = moveItem(set.items || [], from, index)
    void commitOrder(next)
  }

  function onDragEnd() {
    dragFrom.current = null
    setDragOver(null)
  }

  async function confirmDeleteSet() {
    if (!set || set.isSystem) return
    setBusyConfirm(true)
    const res = await deleteProblemset(set.id)
    setBusyConfirm(false)
    if (!res.success) {
      toast.error(res.message || '没删掉')
      return
    }
    toast.success('已删除')
    setDeleteOpen(false)
    navigate('/problemset')
  }

  async function searchBank() {
    const res = await listProblems({
      page: 1,
      pageSize: 10,
      keyword: bankQ.trim() || undefined,
    })
    setBankSearched(true)
    if (res.success && res.data) {
      setBankHits(res.data.data || [])
    } else {
      setBankHits([])
      toast.error(res.message || '没搜到')
    }
  }

  async function handleAddById(problemId: number) {
    if (!set) return
    setAdding(true)
    const res = await addProblemToSet({ problemsetId: set.id, problemId })
    setAdding(false)
    if (!res.success) {
      toast.error(res.message || '没加进去')
      return
    }
    toast.success(
      res.data?.fetchTriggered
        ? '已加入，正在拉取题面'
        : '已加入题单',
    )
    setAddOpen(false)
    void load()
  }

  async function handleRecognizeUrl() {
    if (!set || !url.trim()) {
      toast.error('粘贴一下题目链接')
      return
    }
    const pasted = url.trim()
    setAdding(true)
    setUrlPhase('recognizing')
    setRecognized(null)
    setUrlFailMsg('')
    // 先只入库识别，确认后再挂到题单
    const res = await addProblemToSet({ url: pasted })
    if (!res.success) {
      setAdding(false)
      setUrlPhase('failed')
      setUrlFailMsg(
        res.code === 'URL_PARSE_FAILED'
          ? '从这条链接认不出题目'
          : res.message || '没识别出来',
      )
      return
    }
    const pid = res.data?.problemId
    if (!pid) {
      setAdding(false)
      setUrlPhase('failed')
      setUrlFailMsg('没识别出来，手写加题吧')
      return
    }
    const seed = {
      platform: res.data?.platform,
      title: res.data?.title,
      externalId: res.data?.externalId,
    }
    const hit = await waitForProblemRecognized(pid, { deadlineMs: 5000, seed })
    setAdding(false)
    if (hit) {
      setRecognized(hit)
      setUrlPhase('confirm')
      return
    }
    // 5s 无结果：关窗，后台继续
    setAddOpen(false)
    resetUrlAdd()
    toast.message('正在识别题目…', {
      description: '题面拉取有点慢，识别好了会通知你',
    })
    const setId = set.id
    bgWatchStop.current?.()
    bgWatchStop.current = watchProblemInBackground(pid, {
      seed,
      onSuccess: (p) => {
        bgWatchStop.current = null
        toast.success(`已识别：${formatRecognizedProblemLine(p)}`, {
          action: {
            label: '加入题单',
            onClick: () => {
              void (async () => {
                const r = await addProblemToSet({
                  problemsetId: setId,
                  problemId: p.id,
                })
                if (!r.success) {
                  toast.error(r.message || '没加进去')
                  return
                }
                toast.success('已加入题单')
                void load()
              })()
            },
          },
        })
      },
      onFail: (reason) => {
        bgWatchStop.current = null
        toast.error(reason || '没识别出来', {
          description: '可以手写加题，或先放弃',
          action: {
            label: '手写加题',
            onClick: () => openManualAdd(pasted),
          },
        })
      },
    })
  }

  async function confirmRecognizedToSet() {
    if (!set || !recognized) return
    setAdding(true)
    const res = await addProblemToSet({
      problemsetId: set.id,
      problemId: recognized.id,
    })
    setAdding(false)
    if (!res.success) {
      toast.error(res.message || '没加进去')
      return
    }
    toast.success(`已加入：${formatRecognizedProblemLine(recognized)}`)
    setAddOpen(false)
    resetUrlAdd()
    void load()
  }

  function openEdit() {
    if (!set) return
    setEditTitle(set.title)
    setEditDesc(set.description || '')
    setEditVis((set.visibility as ProblemsetVisibility) || 'private')
    setEditPw('')
    setEditOpen(true)
  }

  async function handleSaveEdit() {
    if (!set) return
    setSaving(true)
    const res = await updateProblemset({
      id: set.id,
      title: set.isSystem ? undefined : editTitle.trim(),
      description: editDesc,
      visibility: set.isSystem ? undefined : editVis,
      password:
        !set.isSystem && editVis === 'password' && editPw.trim()
          ? editPw.trim()
          : undefined,
      clearPassword: !set.isSystem && editVis !== 'password',
    })
    setSaving(false)
    if (!res.success || !res.data) {
      toast.error(res.message || '保存失败')
      return
    }
    toast.success('已保存')
    setEditOpen(false)
    void load()
  }

  if (loading) {
    return (
      <PageShell>
        <Skeleton className="h-40 w-full rounded-xl" />
      </PageShell>
    )
  }

  if (locked) {
    return (
      <PageShell>
        <div>
          <h2 className="text-lg font-semibold">{set?.title || '密码题单'}</h2>
        </div>
        <Card className="mx-auto max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LockIcon className="size-4" />
              需要密码才能查看
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Input
              type="password"
              placeholder="访问密码"
              aria-label="访问密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleUnlock()
              }}
            />
            <div className="flex gap-2">
              <Button
                type="button"
                disabled={unlocking}
                onClick={() => void handleUnlock()}
              >
                {unlocking ? '验证中…' : '解锁'}
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link to="/problemset">返回</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageShell>
    )
  }

  if (!set) {
    return (
      <PageShell>
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            题单不存在或无权查看
            <div className="mt-4">
              <Button variant="outline" asChild>
                <Link to="/problemset">返回题单</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageShell>
    )
  }

  const items = set.items || []
  const hasAnyTags = items.some((it) => (it.tags?.length ?? 0) > 0)
  const selectedCount = selectedIds.size
  const allSelected =
    items.length > 0 && items.every((it) => selectedIds.has(it.problemId))
  const someSelected =
    items.some((it) => selectedIds.has(it.problemId)) && !allSelected
  const subtitle =
    set.description?.trim() ||
    (set.isSystem && set.kind === 'todo' ? '做对后会自动从这里移除。' : '')

  return (
    <PageShell>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-semibold">{set.title}</h2>
          {subtitle && (
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {!set.isSystem && (
              <Badge variant="outline">
                {visLabel[set.visibility] || set.visibility}
              </Badge>
            )}
            {set.ownerName && <span>作者 {set.ownerName}</span>}
            <span>{set.itemCount} 题</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {hasAnyTags && (
            <div className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-1.5">
              <TagsIcon className="size-3.5 text-muted-foreground" aria-hidden />
              <Label
                htmlFor="ps-show-tags"
                className="cursor-pointer text-xs font-normal text-muted-foreground"
              >
                显示标签
              </Label>
              <Switch
                id="ps-show-tags"
                size="sm"
                checked={showTags}
                onCheckedChange={handleShowTagsChange}
                aria-label="显示题目标签"
              />
            </div>
          )}
          {!set.isSystem && set.visibility === 'public' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={Boolean(set.favorited)}
              className={cn(set.favorited && 'text-amber-600')}
              onClick={() => void handleFavorite()}
            >
              <BookmarkIcon
                data-icon="inline-start"
                className={cn(set.favorited && 'fill-current')}
              />
              {set.favorited ? '已收藏' : '收藏'}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={set.liked ? '取消点赞' : '点赞'}
            aria-pressed={Boolean(set.liked)}
            className={cn(set.liked && 'text-rose-600')}
            onClick={() => void handleLike()}
          >
            <HeartIcon
              data-icon="inline-start"
              className={cn(set.liked && 'fill-current')}
            />
            {set.likeCount}
          </Button>
          {set.isOwner && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setAddMode('bank')
                  setBankSearched(false)
                  setAddOpen(true)
                }}
              >
                <PlusIcon data-icon="inline-start" />
                加题
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={openEdit}>
                编辑
              </Button>
              {!set.isSystem && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2Icon data-icon="inline-start" />
                  删除
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              题目列表
              {reordering && (
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  正在保存顺序…
                </span>
              )}
            </CardTitle>
            {set.isOwner && selectedCount > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  已选 {selectedCount} 题
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedIds(new Set())}
                >
                  取消选择
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busyConfirm || reordering}
                  onClick={() => requestBatchRemove()}
                >
                  <Trash2Icon data-icon="inline-start" />
                  批量移除（{selectedCount}）
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <Empty className="border-0 py-8">
              <EmptyHeader>
                <EmptyTitle>还没有题目</EmptyTitle>
              </EmptyHeader>
              {set.isOwner && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setAddMode('bank')
                    setBankSearched(false)
                    setAddOpen(true)
                  }}
                >
                  <PlusIcon data-icon="inline-start" />
                  加题
                </Button>
              )}
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  {set.isOwner && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={
                          allSelected
                            ? true
                            : someSelected
                              ? 'indeterminate'
                              : false
                        }
                        onCheckedChange={(v) => toggleSelectAll(v === true)}
                        aria-label="全选题目"
                      />
                    </TableHead>
                  )}
                  {set.isOwner && <TableHead className="w-10" />}
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>题目</TableHead>
                  <TableHead className="w-28">平台</TableHead>
                  <TableHead className="w-24">状态</TableHead>
                  {set.isOwner && <TableHead className="w-20" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((it, idx) => {
                  const selected = selectedIds.has(it.problemId)
                  return (
                  <TableRow
                    key={it.id || it.problemId}
                    draggable={set.isOwner && !reordering}
                    onDragStart={
                      set.isOwner
                        ? (e) => {
                            // 从勾选框开始拖会误触，仅允许从行其它区域 / 手柄拖
                            const t = e.target as HTMLElement | null
                            if (t?.closest('[data-slot="checkbox"]')) {
                              e.preventDefault()
                              return
                            }
                            onDragStart(idx)
                          }
                        : undefined
                    }
                    onDragOver={
                      set.isOwner ? (e) => onDragOver(e, idx) : undefined
                    }
                    onDragLeave={
                      set.isOwner ? () => onDragLeave(idx) : undefined
                    }
                    onDrop={set.isOwner ? () => onDrop(idx) : undefined}
                    onDragEnd={set.isOwner ? onDragEnd : undefined}
                    data-state={selected ? 'selected' : undefined}
                    className={cn(
                      dragOver === idx && 'bg-muted/60',
                      reordering && 'opacity-70',
                    )}
                  >
                    {set.isOwner && (
                      <TableCell
                        className="w-10"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={selected}
                          onCheckedChange={(v) =>
                            toggleSelected(it.problemId, v === true)
                          }
                          aria-label={`选择 ${it.title || it.problemId}`}
                        />
                      </TableCell>
                    )}
                    {set.isOwner && (
                      <TableCell className="w-10 px-1">
                        <button
                          type="button"
                          className="flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
                          aria-label={`拖动调整「${it.title || it.problemId}」顺序`}
                          title="拖动调整顺序"
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          <GripVerticalIcon className="size-4" />
                        </button>
                      </TableCell>
                    )}
                    <TableCell className="text-muted-foreground">
                      {idx + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <Link
                          to={`/question-bank/detail/${it.problemId}`}
                          className="font-medium hover:text-primary hover:underline"
                        >
                          {it.title || `#${it.problemId}`}
                        </Link>
                        {showTags && (it.tags?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {it.tags!.map((t) => (
                              <Badge
                                key={t}
                                variant="outline"
                                className="border-border/70 bg-muted/50 font-normal text-muted-foreground"
                              >
                                {t}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {it.platform || '—'}
                    </TableCell>
                    <TableCell>
                      {it.userStatus ? (
                        <StatusBadge status={it.userStatus} userStatus />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    {set.isOwner && (
                      <TableCell>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() =>
                            requestRemove(
                              it.problemId,
                              it.title || String(it.problemId),
                            )
                          }
                        >
                          剔除
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 加题：链接识别同弹窗二次确认，不另开窗 */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open)
          if (!open) resetUrlAdd()
        }}
      >
        <DialogContent aria-describedby={undefined} className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>向题单加题</DialogTitle>
          </DialogHeader>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            aria-label="添加方式"
            value={addMode}
            disabled={adding}
            onValueChange={(v) => {
              if (v === 'bank') {
                setAddMode('bank')
                resetUrlAdd()
              } else if (v === 'url') {
                setAddMode('url')
              }
            }}
            className="justify-start"
          >
            <ToggleGroupItem value="bank" className="px-3 text-xs">
              从题库
            </ToggleGroupItem>
            <ToggleGroupItem value="url" className="gap-1.5 px-3 text-xs">
              <LinkIcon />
              粘贴链接
            </ToggleGroupItem>
          </ToggleGroup>
          {addMode === 'bank' ? (
            <div className="flex flex-col gap-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void searchBank()
                }}
              >
                <Input
                  placeholder="搜索题目标题 / 题号"
                  aria-label="搜索题目标题或题号"
                  value={bankQ}
                  onChange={(e) => setBankQ(e.target.value)}
                />
                <Button type="submit" variant="secondary">
                  搜索
                </Button>
              </form>
              {bankHits.length > 0 ? (
                <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
                  {bankHits.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={adding}
                      className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => void handleAddById(p.id)}
                    >
                      <span className="truncate">
                        <span className="text-muted-foreground">
                          [{p.platform}]{' '}
                        </span>
                        {p.title || p.externalId}
                      </span>
                      <PlusIcon className="size-4 shrink-0" />
                    </button>
                  ))}
                </div>
              ) : bankSearched ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  没有找到匹配的题目
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="ps-url">题目链接</FieldLabel>
                  <Input
                    id="ps-url"
                    value={url}
                    disabled={adding || urlPhase === 'confirm'}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      if (urlPhase === 'failed' || urlPhase === 'confirm') {
                        setUrlPhase('idle')
                        setRecognized(null)
                        setUrlFailMsg('')
                      }
                    }}
                    placeholder="https://codeforces.com/contest/… 等"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && urlPhase !== 'confirm') {
                        e.preventDefault()
                        void handleRecognizeUrl()
                      }
                    }}
                  />
                </Field>
              </FieldGroup>
              {urlPhase === 'recognizing' && (
                <p className="text-sm text-muted-foreground">正在识别题目…</p>
              )}
              {urlPhase === 'confirm' && recognized && (
                <div className="rounded-md border bg-muted/40 px-3 py-3 text-sm">
                  <p className="text-muted-foreground">识别结果</p>
                  <p className="mt-1 font-medium">
                    {formatRecognizedProblemLine(recognized)}
                  </p>
                </div>
              )}
              {urlPhase === 'failed' && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm">
                  <p className="font-medium text-destructive">识别失败</p>
                  <p className="mt-1 text-muted-foreground">
                    {urlFailMsg || '认不出这个链接'}
                  </p>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {addMode === 'url' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => openManualAdd(url)}
              >
                手写加题
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAddOpen(false)
                  resetUrlAdd()
                }}
              >
                取消
              </Button>
              {addMode === 'url' &&
                (urlPhase === 'confirm' ? (
                  <Button
                    type="button"
                    disabled={adding}
                    onClick={() => void confirmRecognizedToSet()}
                  >
                    {adding ? '加入中…' : '确认加入'}
                  </Button>
                ) : urlPhase === 'failed' ? (
                  <Button type="button" onClick={() => openManualAdd(url)}>
                    去手写加题
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={adding}
                    onClick={() => void handleRecognizeUrl()}
                  >
                    {adding ? '识别中…' : '识别'}
                  </Button>
                ))}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑 */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>编辑题单</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            {!set.isSystem && (
              <Field>
                <FieldLabel htmlFor="edit-ps-title">标题</FieldLabel>
                <Input
                  id="edit-ps-title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={100}
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="edit-ps-desc">描述</FieldLabel>
              <Textarea
                id="edit-ps-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                rows={3}
              />
            </Field>
            {!set.isSystem && (
              <>
                <Field>
                  <FieldLabel htmlFor="edit-ps-vis">可见性</FieldLabel>
                  <Select
                    value={editVis}
                    onValueChange={(v) => setEditVis(v as ProblemsetVisibility)}
                  >
                    <SelectTrigger id="edit-ps-vis">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="private">私有</SelectItem>
                        <SelectItem value="password">需要密码</SelectItem>
                        <SelectItem value="public">公开到广场</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                {editVis === 'password' && (
                  <Field>
                    <FieldLabel htmlFor="edit-ps-pw">
                      新密码（留空则保持原密码）
                    </FieldLabel>
                    <Input
                      id="edit-ps-pw"
                      type="password"
                      value={editPw}
                      onChange={(e) => setEditPw(e.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                )}
              </>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveEdit()}
            >
              {saving ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!removePlan && removePlan.length > 0}
        onOpenChange={(open) => {
          if (!open && !busyConfirm) setRemovePlan(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {removePlan && removePlan.length > 1
                ? `从题单移除 ${removePlan.length} 题？`
                : '从题单移除？'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {removePlan && removePlan.length > 1
                ? `确定移除选中的 ${removePlan.length} 道题？`
                : `要把「${removePlan?.[0]?.title || removePlan?.[0]?.problemId}」从题单移走吗？`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyConfirm}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyConfirm}
              onClick={(e) => {
                e.preventDefault()
                void confirmRemove()
              }}
            >
              {busyConfirm
                ? '处理中…'
                : removePlan && removePlan.length > 1
                  ? `确认移除 ${removePlan.length} 题`
                  : '确认移除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && !busyConfirm) setDeleteOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除题单？</AlertDialogTitle>
            <AlertDialogDescription>
              确定删除题单「{set.title}」？删除后无法恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyConfirm}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyConfirm}
              onClick={(e) => {
                e.preventDefault()
                void confirmDeleteSet()
              }}
            >
              {busyConfirm ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </PageShell>
  )
}
