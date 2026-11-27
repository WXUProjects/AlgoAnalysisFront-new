import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { getPrivacyStatus, updatePrivacy } from '@/api/social'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { Spinner } from '@/components/ui/spinner'

/**
 * 首次登录未配置公共域隐私时强制弹窗。
 * 私人域组织内这些开关不生效，但仍需完成一次确认。
 */
export function PrivacySetupDialog() {
  const { isLogin, ready } = useAuth()
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [allowPublicProfile, setAllowPublicProfile] = useState(true)
  const [allowPublicFeed, setAllowPublicFeed] = useState(true)

  const check = useCallback(async () => {
    if (!ready || !isLogin) {
      setOpen(false)
      return
    }
    setChecking(true)
    const res = await getPrivacyStatus()
    setChecking(false)
    if (res.success && res.data && !res.data.privacyConfigured) {
      setAllowPublicProfile(true)
      setAllowPublicFeed(true)
      setOpen(true)
    } else {
      setOpen(false)
    }
  }, [isLogin, ready])

  useEffect(() => {
    void check()
  }, [check])

  async function handleSave() {
    setSaving(true)
    const res = await updatePrivacy({ allowPublicProfile, allowPublicFeed })
    setSaving(false)
    if (!res.success) {
      toast.error(res.message || '没保存上，过会儿再试')
      return
    }
    toast.success('隐私设置已保存')
    setOpen(false)
  }

  if (!isLogin || checking) return null

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // 未配置完成不允许关闭
        if (!next) return
        setOpen(next)
      }}
    >
      <DialogContent
        showCloseButton={false}
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>公共域隐私</DialogTitle>
          <DialogDescription>
            仅作用于公共域，不影响组织内成员查看。
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-3">
          <Field orientation="horizontal">
            <FieldLabel htmlFor="privacy-profile" className="flex-1">
              允许他人查看个人资料
            </FieldLabel>
            <Switch
              id="privacy-profile"
              checked={allowPublicProfile}
              onCheckedChange={setAllowPublicProfile}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="privacy-feed" className="flex-1">
              出现在公共域动态
            </FieldLabel>
            <Switch
              id="privacy-feed"
              checked={allowPublicFeed}
              onCheckedChange={setAllowPublicFeed}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button type="button" disabled={saving} onClick={() => void handleSave()}>
            {saving ? <Spinner data-icon="inline-start" /> : null}
            确认并继续
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
