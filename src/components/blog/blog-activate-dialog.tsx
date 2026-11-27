import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  activateBlog,
  getBlogActivationStatus,
  getBlogAgreement,
} from '@/api/blog'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 开通成功后回调 */
  onActivated?: () => void
  /** 强制展示（管理发文等） */
  force?: boolean
}

/**
 * 初次开通博客：阅读协议 + 勾选同意，不同意则不能开通。
 */
export function BlogActivateDialog({
  open,
  onOpenChange,
  onActivated,
}: Props) {
  const { isLogin, ready } = useAuth()
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [title, setTitle] = useState('个人博客开通协议')
  const [content, setContent] = useState('')
  const [version, setVersion] = useState('')
  const [agreed, setAgreed] = useState(false)

  useEffect(() => {
    if (!open) return
    setAgreed(false)
    setLoading(true)
    void getBlogAgreement().then((res) => {
      setLoading(false)
      if (res.success && res.data) {
        setTitle(res.data.title || '个人博客开通协议')
        setContent(res.data.content || '')
        setVersion(res.data.agreementVersion || '')
        if (res.data.activated) {
          onOpenChange(false)
          onActivated?.()
        }
      } else {
        toast.error(res.message || '协议没加载出来')
      }
    })
  }, [open, onOpenChange, onActivated])

  async function handleActivate() {
    if (!agreed) {
      toast.error('先勾选同意开通协议才行')
      return
    }
    if (!isLogin) {
      toast.error('先登录哦')
      return
    }
    setSubmitting(true)
    const res = await activateBlog({
      accept: true,
      agreementVersion: version || undefined,
      emailNotifyEnabled: false,
      emailNotifyStrategy: 'off',
    })
    setSubmitting(false)
    if (!res.success || !res.data?.activated) {
      toast.error(res.message || '没开通成功')
      return
    }
    toast.success('个人博客开通啦')
    onOpenChange(false)
    onActivated?.()
  }

  if (ready && !isLogin) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>登录后开通个人博客</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button asChild>
              <Link
                to={`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`}
              >
                去登录
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-lg"
      >
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="flex items-baseline gap-2">
            <span>{title}</span>
            {version ? (
              <span className="text-xs font-normal text-muted-foreground">
                v{version}
              </span>
            ) : null}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 px-6 py-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              加载协议…
            </div>
          ) : (
            <div className="h-[min(50vh,360px)] overflow-y-auto rounded-md border bg-muted/30 p-3">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground">
                {content || '还没有协议内容'}
              </pre>
            </div>
          )}
          <div className="mt-4 flex items-start gap-2">
            <Checkbox
              id="blog-agree"
              checked={agreed}
              onCheckedChange={(v) => setAgreed(v === true)}
              disabled={loading || submitting}
            />
            <Label
              htmlFor="blog-agree"
              className="cursor-pointer text-sm leading-snug font-normal"
            >
              我已阅读并同意《个人博客开通协议》，愿意遵守中国法律法规与平台规则
            </Label>
          </div>
        </div>
        <DialogFooter className="border-t px-6 py-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            不同意
          </Button>
          <Button
            type="button"
            disabled={!agreed || loading || submitting}
            onClick={() => void handleActivate()}
          >
            {submitting ? (
              <>
                <Spinner data-icon="inline-start" />
                开通中…
              </>
            ) : (
              '同意并开通'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 管理入口：检查是否已开通，未开通则弹出协议 */
export async function ensureBlogActivated(): Promise<boolean> {
  const res = await getBlogActivationStatus()
  if (res.success && res.data?.activated) return true
  return false
}
