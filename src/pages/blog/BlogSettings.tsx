import { useEffect, useState } from 'react'
import { Link, Navigate, useOutletContext } from 'react-router-dom'
import {
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  SunIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  getBlogActivationStatus,
  saveBlogNotifyPref,
  saveBlogThemeConfig,
} from '@/api/blog'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  BLOG_THEME_META,
  SOCIAL_LINK_PRESETS,
  type BlogSocialLink,
  type BlogThemeId,
} from '@/lib/blog-theme'
import {
  COLOR_SCHEME_OPTIONS,
  type ColorSchemeMode,
} from '@/lib/color-scheme'
import { cn } from '@/lib/utils'
import type { BlogOutletContext } from '@/layouts/BlogLayout'
import type { BlogEmailNotifyStrategy } from '@shared/api'

const COLOR_SCHEME_ICONS: Record<ColorSchemeMode, typeof SunIcon> = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
}

/**
 * Owner-only: pick shell theme + default color + Chirpy/Mizuki social links.
 */
export function BlogSettingsPage() {
  const { username, isOwner, theme, refreshMeta } =
    useOutletContext<BlogOutletContext>()
  const { isLogin, ready } = useAuth()

  const [themeId, setThemeId] = useState<BlogThemeId>(theme.themeId)
  const [colorScheme, setColorScheme] = useState<ColorSchemeMode>(
    theme.colorScheme,
  )
  const [subtitle, setSubtitle] = useState(theme.subtitle)
  const [aboutMd, setAboutMd] = useState(theme.aboutMd || '')
  const [homeIntroMd, setHomeIntroMd] = useState(theme.homeIntroMd || '')
  const [friendsMd, setFriendsMd] = useState(theme.friendsMd || '')
  const [links, setLinks] = useState<BlogSocialLink[]>(
    theme.socialLinks.length
      ? theme.socialLinks.map((l) => ({ ...l }))
      : [],
  )
  const [saving, setSaving] = useState(false)
  const [emailOn, setEmailOn] = useState(false)
  const [emailStrategy, setEmailStrategy] =
    useState<BlogEmailNotifyStrategy>('off')
  const [savingNotify, setSavingNotify] = useState(false)

  useEffect(() => {
    setThemeId(theme.themeId)
    setColorScheme(theme.colorScheme)
    setSubtitle(theme.subtitle)
    setAboutMd(theme.aboutMd || '')
    setHomeIntroMd(theme.homeIntroMd || '')
    setFriendsMd(theme.friendsMd || '')
    setLinks(theme.socialLinks.map((l) => ({ ...l })))
  }, [
    theme.themeId,
    theme.colorScheme,
    theme.subtitle,
    theme.aboutMd,
    theme.homeIntroMd,
    theme.friendsMd,
    theme.socialLinks,
  ])

  useEffect(() => {
    if (!isLogin || !isOwner) return
    void getBlogActivationStatus().then((res) => {
      if (res.success && res.data) {
        setEmailOn(Boolean(res.data.emailNotifyEnabled))
        setEmailStrategy(
          (res.data.emailNotifyStrategy as BlogEmailNotifyStrategy) || 'off',
        )
      }
    })
  }, [isLogin, isOwner])

  if (ready && !isLogin) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(`/blog/${username}/manage/settings`)}`}
        replace
      />
    )
  }

  if (ready && isLogin && !isOwner) {
    return <Navigate to={`/blog/${username}`} replace />
  }

  function addLink() {
    setLinks((prev) => [...prev, { type: 'github', url: '', label: '' }])
  }

  function updateLink(i: number, patch: Partial<BlogSocialLink>) {
    setLinks((prev) =>
      prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)),
    )
  }

  function removeLink(i: number) {
    setLinks((prev) => prev.filter((_, idx) => idx !== i))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const cleaned = links
      .map((l) => ({
        type: l.type.trim().toLowerCase(),
        url: l.url.trim(),
        label: (l.label || '').trim() || undefined,
      }))
      .filter((l) => l.type && l.url)

    setSaving(true)
    const res = await saveBlogThemeConfig({
      themeId,
      colorScheme,
      subtitle: subtitle.trim(),
      socialLinks: cleaned,
      aboutMd,
      homeIntroMd,
      friendsMd,
    })
    setSaving(false)
    if (!res.success || !res.data) {
      toast.error(res.message || '没保存上')
      return
    }
    toast.success('外观已保存')
    await refreshMeta()
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold tracking-tight">
            外观设置
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="flex flex-col gap-6">
            <Field>
              <FieldLabel>主题</FieldLabel>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(Object.keys(BLOG_THEME_META) as BlogThemeId[]).map((id) => {
                  const meta = BLOG_THEME_META[id]
                  const active = themeId === id
                  return (
                    <div
                      key={id}
                      className={cn(
                        'flex flex-col rounded-xl border transition-colors',
                        active
                          ? 'border-2 border-primary bg-primary/5'
                          : 'hover:bg-muted/50',
                      )}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => setThemeId(id)}
                        className="flex-1 p-4 text-left"
                      >
                        <div className="font-medium">{meta.label}</div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {meta.description}
                        </p>
                      </button>
                      {meta.creditUrl ? (
                        <div className="px-4 pb-3">
                          <a
                            href={meta.creditUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block text-[11px] text-primary hover:underline"
                          >
                            来源：{meta.credit || meta.creditUrl}
                          </a>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </Field>

            <Field>
              <FieldLabel>默认明暗</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {COLOR_SCHEME_OPTIONS.map((opt) => {
                  const active = colorScheme === opt.id
                  const Icon = COLOR_SCHEME_ICONS[opt.id]
                  return (
                    <Button
                      key={opt.id}
                      type="button"
                      variant={active ? 'default' : 'outline'}
                      size="sm"
                      aria-pressed={active}
                      onClick={() => setColorScheme(opt.id)}
                    >
                      <Icon data-icon="inline-start" />
                      {opt.label}
                    </Button>
                  )
                })}
              </div>
            </Field>

            <Field>
              <FieldLabel htmlFor="blog-subtitle">副标题 / 简介</FieldLabel>
              <Input
                id="blog-subtitle"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="一句话介绍你的博客"
                maxLength={200}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="blog-home-intro">首页介绍</FieldLabel>
              <Textarea
                id="blog-home-intro"
                value={homeIntroMd}
                onChange={(e) => setHomeIntroMd(e.target.value)}
                rows={4}
                placeholder="支持 Markdown，留空不显示"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="blog-about-md">关于</FieldLabel>
              <Textarea
                id="blog-about-md"
                value={aboutMd}
                onChange={(e) => setAboutMd(e.target.value)}
                rows={6}
                placeholder="支持 Markdown，留空用默认"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="blog-friends-md">友链</FieldLabel>
              <Textarea
                id="blog-friends-md"
                value={friendsMd}
                onChange={(e) => setFriendsMd(e.target.value)}
                rows={6}
                placeholder="支持 Markdown，留空不显示入口"
              />
            </Field>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel>外链图标</FieldLabel>
                <Button type="button" variant="outline" size="sm" onClick={addLink}>
                  <PlusIcon data-icon="inline-start" />
                  添加
                </Button>
              </div>
              {links.length === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
                  还没有添加外链
                </div>
              ) : (
                <ul className="flex flex-col gap-3">
                  {links.map((l, i) => (
                    <li
                      key={i}
                      className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[140px_1fr_1fr_auto]"
                    >
                      <Select
                        value={l.type || 'custom'}
                        onValueChange={(v) =>
                          updateLink(i, { type: v || 'custom' })
                        }
                      >
                        <SelectTrigger aria-label="外链类型">
                          <SelectValue placeholder="类型" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {SOCIAL_LINK_PRESETS.map((p) => (
                              <SelectItem key={p.type} value={p.type}>
                                {p.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <Input
                        value={l.url}
                        onChange={(e) => updateLink(i, { url: e.target.value })}
                        aria-label="链接地址"
                        placeholder={
                          SOCIAL_LINK_PRESETS.find((p) => p.type === l.type)
                            ?.placeholder || 'https://…'
                        }
                      />
                      <Input
                        value={l.label || ''}
                        onChange={(e) =>
                          updateLink(i, { label: e.target.value })
                        }
                        aria-label="显示名称"
                        placeholder="显示名称"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => removeLink(i)}
                        aria-label="删除"
                      >
                        <Trash2Icon />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button type="submit" disabled={saving}>
                {saving ? '保存中…' : '保存外观'}
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link to={`/blog/${username}`}>打开博客</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">互动邮件通知</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <FieldLabel htmlFor="blog-email-on">点赞/评论邮件通知</FieldLabel>
            <Switch
              id="blog-email-on"
              checked={emailOn}
              onCheckedChange={(v) => {
                setEmailOn(v)
                if (v && emailStrategy === 'off') setEmailStrategy('immediate')
                if (!v) setEmailStrategy('off')
              }}
            />
          </div>
          {emailOn ? (
            <Field className="max-w-xs">
              <FieldLabel htmlFor="blog-email-strategy">发送策略</FieldLabel>
              <Select
                value={emailStrategy === 'off' ? 'immediate' : emailStrategy}
                onValueChange={(v) =>
                  setEmailStrategy(
                    (v || 'immediate') as BlogEmailNotifyStrategy,
                  )
                }
              >
                <SelectTrigger id="blog-email-strategy">
                  <SelectValue placeholder="策略" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="immediate">立即发送</SelectItem>
                    <SelectItem value="digest_daily">每日摘要</SelectItem>
                    <SelectItem value="random">随机时段发送</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={savingNotify}
              onClick={async () => {
                setSavingNotify(true)
                const res = await saveBlogNotifyPref({
                  emailNotifyEnabled: emailOn,
                  emailNotifyStrategy: emailOn ? emailStrategy : 'off',
                })
                setSavingNotify(false)
                if (!res.success) {
                  toast.error(res.message || '没保存上')
                  return
                }
                toast.success('通知偏好已保存')
              }}
            >
              {savingNotify ? '保存中…' : '保存通知偏好'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
