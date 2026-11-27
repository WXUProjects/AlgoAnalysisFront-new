import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import { listBlogByUsername, listBlogCategories } from '@/api/blog'
import { useAuth } from '@/auth/AuthContext'
import { BlogActivateDialog } from '@/components/blog/blog-activate-dialog'
import { BlogColorSchemeProvider } from '@/components/blog/blog-color-scheme'
import { ChirpyShell } from '@/components/blog/chirpy-shell'
import { MizukiShell } from '@/components/blog/mizuki-shell'
import { SimpleShell } from '@/components/blog/simple-shell'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useDocumentMeta } from '@/hooks/use-document-meta'
import {
  blogThemeStyle,
  resolveBlogTheme,
  type BlogThemeContext,
} from '@/lib/blog-theme'
import { formatDocumentTitle, resolvePageTitle } from '@/lib/page-title'
import { MotionProvider } from '@/motion/MotionContext'
import type {
  BlogArticle,
  BlogAuthor,
  BlogCategory,
} from '@shared/api'
import '@/styles/blog-chirpy.css'
import '@/styles/blog-mizuki.css'

export type BlogOutletContext = {
  username: string
  author: BlogAuthor | null
  isOwner: boolean
  theme: BlogThemeContext
  categories: BlogCategory[]
  recentPosts: BlogArticle[]
  refreshMeta: () => Promise<void>
  setBreadcrumb: (items: { label: string; to?: string }[]) => void
  setShowPanel: (show: boolean) => void
  /** Chirpy right-panel slot (e.g. article TOC) */
  setPanelExtra: (node: React.ReactNode) => void
}

/**
 * Independent blog shell — not AppLayout.
 * Default theme: Mizuki；可选 Chirpy / 简约。
 */
export function BlogLayout() {
  const { username = '' } = useParams<{ username: string }>()
  const { isLogin, user, ready } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [author, setAuthor] = useState<BlogAuthor | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [activated, setActivated] = useState(false)
  const [themeEnabled, setThemeEnabled] = useState(false)
  const [themeId, setThemeId] = useState<string>('mizuki')
  const [colorScheme, setColorScheme] = useState<string>('system')
  const [subtitle, setSubtitle] = useState('')
  const [socialLinks, setSocialLinks] = useState<
    BlogThemeContext['socialLinks']
  >([])
  const [aboutMd, setAboutMd] = useState('')
  const [homeIntroMd, setHomeIntroMd] = useState('')
  const [friendsMd, setFriendsMd] = useState('')
  const [categories, setCategories] = useState<BlogCategory[]>([])
  const [recentPosts, setRecentPosts] = useState<BlogArticle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activateOpen, setActivateOpen] = useState(false)
  const [breadcrumb, setBreadcrumb] = useState<
    { label: string; to?: string }[]
  >([{ label: '首页' }])
  const [showPanel, setShowPanel] = useState(true)
  const [panelExtra, setPanelExtra] = useState<ReactNode>(null)

  const refreshMeta = useCallback(async () => {
    if (!username) return
    const res = await listBlogByUsername({ username, page: 1, pageSize: 8 })
    if (!res.success || !res.data) {
      setError(res.message || '没找到这个博客')
      setAuthor(null)
      setIsOwner(false)
      setActivated(false)
      setCategories([])
      setRecentPosts([])
      return
    }
    setError('')
    setAuthor(res.data.author)
    setIsOwner(res.data.isOwner)
    setActivated(res.data.activated)
    setThemeEnabled(res.data.themeEnabled)
    setThemeId(res.data.themeId || 'mizuki')
    setColorScheme(res.data.colorScheme || 'system')
    setSubtitle(res.data.subtitle || '')
    setSocialLinks(res.data.socialLinks || [])
    setAboutMd(res.data.aboutMd || '')
    setHomeIntroMd(res.data.homeIntroMd || '')
    setFriendsMd(res.data.friendsMd || '')
    setRecentPosts(res.data.list || [])
    // 未开通不拉分类，避免空壳噪声
    if (res.data.activated) {
      const cats = await listBlogCategories(username)
      setCategories(cats.data || [])
    } else {
      setCategories([])
    }
  }, [username])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      await refreshMeta()
      if (!cancelled) setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [username, ready, isLogin, user?.userId, refreshMeta])

  // default breadcrumb from path
  // Note: do NOT clear panelExtra on article routes — child owns TOC and parent
  // effects run after children, which used to wipe the outline every time.
  useEffect(() => {
    const base = `/blog/${username}`
    const path = location.pathname
    // Mizuki keeps profile sidebar on secondary pages; Chirpy hides right panel
    const secondaryPanel = themeId === 'mizuki'
    if (path === base || path === `${base}/`) {
      setBreadcrumb([{ label: '首页' }])
      setShowPanel(true)
      setPanelExtra(null)
      return
    }
    if (path.startsWith(`${base}/categories`)) {
      setBreadcrumb([
        { label: '首页', to: base },
        { label: '分类' },
      ])
      setShowPanel(secondaryPanel)
      setPanelExtra(null)
      return
    }
    if (path.startsWith(`${base}/archives`)) {
      setBreadcrumb([
        { label: '首页', to: base },
        { label: '归档' },
      ])
      setShowPanel(secondaryPanel)
      setPanelExtra(null)
      return
    }
    if (path.startsWith(`${base}/about`)) {
      setBreadcrumb([
        { label: '首页', to: base },
        { label: '关于' },
      ])
      setShowPanel(secondaryPanel)
      setPanelExtra(null)
      return
    }
    if (path.startsWith(`${base}/friends`)) {
      setBreadcrumb([
        { label: '首页', to: base },
        { label: '友链' },
      ])
      setShowPanel(secondaryPanel)
      setPanelExtra(null)
      return
    }
    // 写文章 / 编辑：与文章阅读页同宽（保留侧栏栅格）
    if (
      path.includes('/manage/new') ||
      /\/manage\/edit(\/|$)/.test(path)
    ) {
      setBreadcrumb([
        { label: '首页', to: base },
        { label: '管理', to: `${base}/manage` },
        { label: path.includes('/manage/new') ? '写文章' : '编辑' },
      ])
      setShowPanel(true)
      setPanelExtra(null)
      return
    }
    // 其它管理页：隐藏侧栏
    if (path.startsWith(`${base}/manage`)) {
      setBreadcrumb([
        { label: '首页', to: base },
        { label: '管理' },
      ])
      setShowPanel(false)
      setPanelExtra(null)
      return
    }
    // article page — keep right panel; BlogArticle fills 文章内容 outline
    setShowPanel(true)
  }, [location.pathname, username, themeId])

  const theme = useMemo(
    () =>
      resolveBlogTheme({
        themeId,
        colorScheme,
        subtitle,
        socialLinks,
        aboutMd,
        homeIntroMd,
        friendsMd,
        enabled: themeEnabled,
      }),
    [
      themeId,
      colorScheme,
      subtitle,
      socialLinks,
      aboutMd,
      homeIntroMd,
      friendsMd,
      themeEnabled,
    ],
  )
  const themeStyle = blogThemeStyle(theme)
  const displayName = author?.name || author?.username || username
  const pageTitle = resolvePageTitle(location.pathname) || '博客'
  const isArticleRoute =
    /^\/blog\/[^/]+\/[^/]+$/.test(location.pathname.replace(/\/+$/, '')) &&
    !/\/(manage|categories|archives|about|friends)$/.test(
      location.pathname.replace(/\/+$/, ''),
    )
  // 文章页由 BlogArticle 写真实标题；壳层只处理博客首页/分类等
  // 个人博客分享图：博客身份图（作者头像）；siteName 保留 GoAlgo
  useDocumentMeta(
    isArticleRoute
      ? null
      : {
          title: formatDocumentTitle(pageTitle, displayName || '博客'),
          description:
            subtitle?.trim() ||
            `${displayName || username} 的算法博客，分享解题思路与训练笔记`,
          image: author?.avatar || undefined,
          url: location.pathname,
          type: 'profile',
          siteName: 'GoAlgo',
        },
  )

  const outletCtx: BlogOutletContext = {
    username,
    author,
    isOwner,
    theme,
    categories,
    recentPosts,
    refreshMeta,
    setBreadcrumb,
    setShowPanel,
    setPanelExtra,
  }

  // 加载中 / 错误 / 未开通：不进完整主题壳
  if (loading || error || !activated) {
    return (
      <MotionProvider>
        <TooltipProvider delayDuration={300}>
          <div
            className="flex min-h-svh flex-col bg-background text-foreground"
            data-blog-shell="1"
            data-blog-theme="simple"
          >
            <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-16">
              {loading ? (
                <div className="flex justify-center py-10">
                  <Spinner className="size-6" />
                </div>
              ) : error ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>{error}</EmptyTitle>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button variant="outline" onClick={() => navigate('/')}>
                      回主站首页
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>此用户未开通博客</EmptyTitle>
                  </EmptyHeader>
                  <EmptyContent>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {isOwner ? (
                        <Button onClick={() => setActivateOpen(true)}>
                          开通博客
                        </Button>
                      ) : null}
                      <Button variant="outline" onClick={() => navigate('/')}>
                        回主站首页
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => navigate('/blog-plaza')}
                      >
                        去博客广场
                      </Button>
                    </div>
                  </EmptyContent>
                </Empty>
              )}
            </div>
            <BlogActivateDialog
              open={activateOpen}
              onOpenChange={setActivateOpen}
              onActivated={() => {
                void refreshMeta()
              }}
            />
            <Toaster />
          </div>
        </TooltipProvider>
      </MotionProvider>
    )
  }

  const body = <Outlet context={outletCtx} />

  return (
    <MotionProvider>
      <TooltipProvider delayDuration={300}>
        <BlogColorSchemeProvider
          username={username}
          authorDefault={theme.colorScheme}
        >
          <div
            style={themeStyle}
            data-blog-shell="1"
            data-blog-theme={theme.themeId}
            data-blog-theme-enabled={theme.enabled ? '1' : '0'}
          >
            {theme.themeId === 'chirpy' ? (
              <ChirpyShell
                username={username}
                author={author}
                displayName={displayName}
                subtitle={theme.subtitle}
                socialLinks={theme.socialLinks}
                friendsMd={theme.friendsMd}
                isOwner={isOwner}
                breadcrumb={breadcrumb}
                recentPosts={recentPosts}
                categories={categories}
                showPanel={showPanel && !loading && !error}
                panelExtra={panelExtra}
              >
                {body}
              </ChirpyShell>
            ) : theme.themeId === 'mizuki' ? (
              <MizukiShell
                username={username}
                author={author}
                displayName={displayName}
                subtitle={theme.subtitle}
                socialLinks={theme.socialLinks}
                friendsMd={theme.friendsMd}
                isOwner={isOwner}
                recentPosts={recentPosts}
                categories={categories}
                showSidebar={showPanel && !loading && !error}
                panelExtra={panelExtra}
              >
                {body}
              </MizukiShell>
            ) : (
              <SimpleShell
                username={username}
                displayName={displayName}
                friendsMd={theme.friendsMd}
                isOwner={isOwner}
              >
                {body}
              </SimpleShell>
            )}
            <Toaster />
          </div>
        </BlogColorSchemeProvider>
      </TooltipProvider>
    </MotionProvider>
  )
}
