import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Link,
  useNavigate,
  useOutletContext,
  useParams,
} from 'react-router-dom'
import {
  ClockIcon,
  EyeIcon,
  HeartIcon,
  LinkIcon,
  LockIcon,
  MessageCircleIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  getBlogArticle,
  listBlogByUsername,
  reportBlogArticle,
  toggleBlogLike,
  unlockBlogArticle,
} from '@/api/blog'
import { toggleCommunityLike } from '@/api/community'
import { useAuth } from '@/auth/AuthContext'
import { MarkdownBody } from '@/components/markdown-body'
import { MarkdownSummary } from '@/components/markdown-summary'
import { ReportDialog } from '@/components/report-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { ArticleToc } from '@/components/blog/article-toc'
import { BlogComments } from '@/components/blog/blog-comments'
import { cn } from '@/lib/utils'
import {
  BLOG_NEW_TAB_PROPS,
  buildArticleOutline,
  ensureOutlineAnchors,
  estimateReadMinutes,
} from '@/lib/blog-nav'
import { useDocumentMeta } from '@/hooks/use-document-meta'
import { clipMetaText } from '@/lib/document-meta'
import { plainTextFromMarkdown } from '@/lib/markdown'
import { safeSessionStorage } from '@/lib/safe-storage'
import type { BlogOutletContext } from '@/layouts/BlogLayout'
import type { BlogArticle as BlogArticleType } from '@shared/api'

const unlockKey = (username: string, slug: string) =>
  `blog-unlock-${username}-${slug}`

export function BlogArticlePage() {
  const { username = '', slug = '' } = useParams()
  const {
    isOwner,
    theme,
    author,
    setBreadcrumb,
    setPanelExtra,
    setShowPanel,
    categories,
  } = useOutletContext<BlogOutletContext>()
  const { isLogin } = useAuth()
  const navigate = useNavigate()

  const [article, setArticle] = useState<BlogArticleType | null>(null)
  const [loading, setLoading] = useState(true)
  const [password, setPassword] = useState('')
  const [unlocking, setUnlocking] = useState(false)
  const [related, setRelated] = useState<BlogArticleType[]>([])
  const [reporting, setReporting] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  /** 竞态守卫：快速切换文章时丢弃旧响应 */
  const loadRequestId = useRef(0)

  const load = async (unlockToken?: string) => {
    const rid = ++loadRequestId.current
    setLoading(true)
    const tokenFromStore =
      safeSessionStorage.get(unlockKey(username, slug)) || undefined
    const res = await getBlogArticle({
      username,
      slug,
      unlockToken: unlockToken || tokenFromStore,
    })
    if (rid !== loadRequestId.current) return
    if (!res.success || !res.data) {
      setArticle(null)
      setLoading(false)
      return
    }
    setArticle(res.data)
    setLoading(false)
    if (res.data.canSeeBody) {
      void loadRelated(res.data, rid)
    }
    setBreadcrumb([
      { label: '首页', to: `/blog/${username}` },
      { label: res.data.title },
    ])
  }

  const loadRelated = async (a: BlogArticleType, rid?: number) => {
    const res = await listBlogByUsername({
      username,
      page: 1,
      pageSize: 8,
      categoryId: a.categoryId || undefined,
    })
    if (rid !== undefined && rid !== loadRequestId.current) return
    if (!res.success || !res.data) {
      setRelated([])
      return
    }
    setRelated(res.data.list.filter((x) => x.id !== a.id).slice(0, 2))
  }

  useEffect(() => {
    void load()
    return () => {
      setPanelExtra(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, slug])

  const authorName =
    article?.author?.name ||
    article?.author?.username ||
    author?.name ||
    author?.username ||
    username
  const articleMetaTitle = article
    ? `${article.title}${authorName ? ` - ${authorName}` : ''}`
    : ''
  const articleMetaDesc = article
    ? clipMetaText(
        plainTextFromMarkdown(
          article.summary ||
            (article.canSeeBody ? article.content || '' : '') ||
            `${authorName} 的文章`,
        ),
      )
    : undefined
  // 博文分享图：优先博主头像；siteName 固定 GoAlgo 品牌
  const articleMetaImage =
    article?.author?.avatar ||
    author?.avatar ||
    article?.coverUrl ||
    undefined
  useDocumentMeta(
    article
      ? {
          title: articleMetaTitle
            ? `${articleMetaTitle} - GoAlgo`
            : 'GoAlgo',
          description: articleMetaDesc,
          image: articleMetaImage,
          url: `/blog/${username}/${slug}`,
          type: 'article',
          siteName: 'GoAlgo',
        }
      : null,
  )

  const toc = useMemo(
    () =>
      article?.canSeeBody
        ? buildArticleOutline(article.content || '', article.title)
        : [],
    [article?.canSeeBody, article?.content, article?.title],
  )

  // Inject anchor ids for bold-fallback / missing heading ids after MD render
  useEffect(() => {
    if (!article?.canSeeBody || toc.length === 0) return
    const apply = () => ensureOutlineAnchors(bodyRef.current, toc)
    apply()
    // MarkdownBody async-highlight may rewrite DOM shortly after
    const t1 = window.setTimeout(apply, 120)
    const t2 = window.setTimeout(apply, 480)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [article?.canSeeBody, article?.content, toc])

  // Right panel TOC for Chirpy / Mizuki (scrollspy lives inside ArticleToc)
  useEffect(() => {
    if (theme.themeId !== 'chirpy' && theme.themeId !== 'mizuki') {
      setPanelExtra(null)
      return
    }
    setShowPanel(true)
    if (toc.length === 0) {
      setPanelExtra(null)
      return
    }
    setPanelExtra(
      <ArticleToc
        toc={toc}
        getBody={() => bodyRef.current}
        variant={theme.themeId === 'mizuki' ? 'mizuki' : 'chirpy'}
      />,
    )
    return () => setPanelExtra(null)
  }, [toc, theme.themeId, setPanelExtra, setShowPanel])

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault()
    if (!article || !password) {
      toast.error('访问密码要填哦')
      return
    }
    setUnlocking(true)
    const res = await unlockBlogArticle(article.id, password)
    setUnlocking(false)
    if (!res.success || !res.data) {
      toast.error(res.message || '密码不对')
      return
    }
    if (res.data.unlockToken) {
      safeSessionStorage.set(
        unlockKey(username, slug),
        res.data.unlockToken,
      )
    }
    setArticle(res.data)
    toast.success('已解锁')
    void loadRelated(res.data, loadRequestId.current)
  }

  async function handleLike() {
    if (!article) return
    if (!isLogin) {
      navigate(
        `/login?redirect=${encodeURIComponent(`/blog/${username}/${slug}`)}`,
      )
      return
    }
    // 题解镜像：点赞走主站题解，计数双向同步
    if (article.sourceSolutionId) {
      const res = await toggleCommunityLike({
        targetType: 'solution',
        targetId: article.sourceSolutionId,
      })
      if (!res.success || !res.data) {
        toast.error(res.message || '没操作成')
        return
      }
      setArticle({
        ...article,
        liked: res.data.liked,
        likeCount: res.data.likeCount,
      })
      return
    }
    const res = await toggleBlogLike(article.id)
    if (!res.success || !res.data) {
      toast.error(res.message || '没操作成')
      return
    }
    setArticle({
      ...article,
      liked: res.data.liked,
      likeCount: res.data.likeCount,
    })
  }

  function handleReport() {
    if (!article) return
    if (!isLogin) {
      navigate(
        `/login?redirect=${encodeURIComponent(`/blog/${username}/${slug}`)}`,
      )
      return
    }
    setReporting(true)
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('链接复制好啦')
    } catch {
      toast.error('复制不了，手动复制地址栏吧')
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="size-6" />
      </div>
    )
  }

  if (!article) {
    return (
      <div className="rounded-lg border border-dashed py-16 text-center text-muted-foreground">
        <p className="mb-4">文章不存在或无权查看</p>
        <Button variant="outline" asChild>
          <Link to={`/blog/${username}`}>返回列表</Link>
        </Button>
      </div>
    )
  }

  const catName = categories.find((c) => c.id === article.categoryId)?.name
  const isChirpy = theme.themeId === 'chirpy'
  const isMizuki = theme.themeId === 'mizuki'
  const published = new Date(
    (article.publishedAt || article.createdAt) * 1000,
  ).toLocaleString('zh-CN')
  const readMin = estimateReadMinutes(article.content)
  const editHref = `/blog/${username}/manage/edit/${article.id}`

  const unlockBlock =
    article.requiresPassword && !article.canSeeBody ? (
      <div
        className={
          isChirpy
            ? 'mt-6 rounded-[10px] bg-[var(--card-bg)] p-6 shadow-[var(--card-shadow)]'
            : isMizuki
              ? 'mz-section-card'
              : 'rounded-xl border bg-card p-6 shadow-sm'
        }
      >
        <div className="mb-4 flex items-center gap-2 font-medium">
          <LockIcon className="size-4 text-primary" aria-hidden />
          这篇文章需要密码
        </div>
        <form onSubmit={handleUnlock} className="flex flex-wrap gap-2">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="输入访问密码"
            aria-label="访问密码"
            className="max-w-xs"
            autoComplete="off"
          />
          <Button type="submit" disabled={unlocking}>
            {unlocking ? '验证中…' : '解锁'}
          </Button>
        </form>
      </div>
    ) : null

  const mobileToc =
    isChirpy && article.canSeeBody && toc.length > 0 ? (
      <details className="chirpy-toc-mobile mb-6 rounded-[10px] border border-[var(--main-border-color)] bg-[var(--card-bg)] p-3 xl:hidden">
        <summary className="cursor-pointer select-none font-semibold text-[var(--label-color)]">
          文章内容
        </summary>
        <ul className="chirpy-toc-list mt-2">
          {toc.map((item) => (
            <li
              key={item.id}
              className="chirpy-toc-item"
              style={{
                paddingLeft: `${Math.max(0, item.level - 1) * 0.7}rem`,
              }}
            >
              <a
                href={item.id === 'article-top' ? '#' : `#${item.id}`}
                className="chirpy-toc-link"
                onClick={(e) => {
                  e.preventDefault()
                  if (item.id === 'article-top') {
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                    return
                  }
                  ensureOutlineAnchors(bodyRef.current, toc)
                  document
                    .getElementById(item.id)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
              >
                {item.text}
              </a>
            </li>
          ))}
        </ul>
      </details>
    ) : null

  const bodyBlock =
    !article.requiresPassword || article.canSeeBody ? (
      isChirpy ? (
        <div ref={bodyRef} className="chirpy-prose content" id="article-body">
          {mobileToc}
          <MarkdownBody
            content={article.content || ''}
            mode="markdown"
            emptyText="（空空的）"
            className="prose-blog"
            enableLightbox
          />
        </div>
      ) : isMizuki ? (
        <div ref={bodyRef} className="mz-prose" id="article-body">
          <MarkdownBody
            content={article.content || ''}
            mode="markdown"
            emptyText="（空空的）"
            className="prose-blog"
            enableLightbox
          />
        </div>
      ) : (
        <div ref={bodyRef} className="rounded-xl border bg-card p-6 shadow-sm">
          <MarkdownBody
            content={article.content || ''}
            mode="markdown"
            emptyText="（空空的）"
            className="prose-blog text-[15px] leading-relaxed"
            enableLightbox
          />
        </div>
      )
    ) : null

  /** 文末显式点赞：不埋在标题 meta 里，读完再点更自然 */
  const likeBlock = article.canSeeBody ? (
    <div
      className={
        isChirpy
          ? 'mt-12 flex flex-col items-center border-b border-[var(--main-border-color)] pb-8'
          : isMizuki
            ? 'mt-10 flex flex-col items-center border-t border-dashed border-[var(--mz-line)] pt-6'
            : 'flex flex-col items-center border-t pt-6'
      }
    >
      <Button
        type="button"
        size="lg"
        variant={article.liked ? 'default' : 'outline'}
        onClick={() => void handleLike()}
        className="min-w-40"
        aria-pressed={article.liked}
      >
        <HeartIcon
          data-icon="inline-start"
          className={cn(article.liked && 'fill-current')}
        />
        {article.liked ? '已点赞' : '点赞'}
        {(article.likeCount ?? 0) > 0 ? ` · ${article.likeCount}` : ''}
      </Button>
    </div>
  ) : null

  const shareBlock = article.canSeeBody ? (
    <div
      className={
        isChirpy
          ? 'post-tail-wrapper mt-6 flex flex-wrap items-center justify-end gap-3 pb-6'
          : isMizuki
            ? 'mt-6 flex flex-wrap items-center justify-end gap-3'
            : 'flex flex-wrap items-center justify-end gap-3'
      }
    >
      <button
        type="button"
        onClick={() => void handleCopyLink()}
        className="inline-flex items-center gap-1.5 text-sm text-[var(--link-color,var(--primary))] hover:underline"
      >
        <LinkIcon className="size-3.5" aria-hidden />
        复制链接
      </button>
      {!isOwner ? (
        <button
          type="button"
          onClick={handleReport}
          className="text-sm text-muted-foreground hover:text-destructive hover:underline"
        >
          举报
        </button>
      ) : null}
    </div>
  ) : null

  const relatedBlock =
    article.canSeeBody && related.length > 0 ? (
      <section
        id="related-posts"
        className={
          isChirpy
            ? 'mt-10 flex flex-col gap-3'
            : isMizuki
              ? 'mz-section-card flex flex-col gap-3'
              : 'mt-6 flex flex-col gap-3 rounded-xl border bg-card p-5'
        }
      >
        <h3
          className={
            isChirpy
              ? 'text-[1.1rem] font-semibold text-[var(--label-color)]'
              : isMizuki
                ? 'text-base font-semibold text-[var(--mz-text-90)]'
                : 'text-base font-semibold'
          }
        >
          相关文章
        </h3>
        <ul className="grid gap-3 sm:grid-cols-2">
          {related.map((a) => (
            <li key={a.id}>
              <Link
                to={`/blog/${username}/${a.slug}`}
                className={
                  isChirpy
                    ? 'block rounded-[10px] bg-[var(--card-bg)] p-3 shadow-[var(--card-shadow)] transition hover:bg-[var(--card-hover-bg)]'
                    : isMizuki
                      ? 'block rounded-[var(--mz-radius-sm)] bg-[var(--mz-btn-bg)] p-3 transition hover:bg-[var(--mz-btn-bg-hover)]'
                      : 'block rounded-lg border p-3 hover:border-primary/40'
                }
              >
                <h4 className="line-clamp-2 font-medium">{a.title}</h4>
                {a.summary ? (
                  <MarkdownSummary
                    content={a.summary}
                    className="mt-1 line-clamp-2 text-sm text-muted-foreground"
                  />
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null

  const commentsBlock = article.canSeeBody ? (
    <BlogComments
      articleId={article.id}
      sourceSolutionId={article.sourceSolutionId}
      sourceProblemId={article.sourceProblemId}
      isOwner={isOwner}
      loginRedirect={`/blog/${username}/${slug}`}
      className={
        isChirpy
          ? 'mt-10 rounded-[10px] bg-[var(--card-bg)] p-6 shadow-[var(--card-shadow)]'
          : isMizuki
            ? 'mz-section-card mt-0'
            : 'rounded-xl border bg-card p-6 shadow-sm'
      }
      onCountDelta={(delta) => {
        setArticle((prev) =>
          prev
            ? {
                ...prev,
                commentCount: Math.max(0, (prev.commentCount || 0) + delta),
              }
            : prev,
        )
      }}
    />
  ) : null

  const reportDialog = (
    <ReportDialog
      open={reporting}
      onOpenChange={setReporting}
      targetLabel="博客"
      onSubmit={(reason) =>
        reportBlogArticle({ articleId: article.id, reason })
      }
    />
  )

  if (isChirpy) {
    return (
      <article className="chirpy-article px-1 pt-4">
        <header>
          <h1>
            {article.title}
          </h1>
          {/* 摘要字段保留，正文页不渲染；只在列表卡片展示 */}
          <div className="post-meta flex flex-wrap items-center gap-y-1">
            <span>
              <Link to={`/blog/${username}`}>@{username}</Link>
            </span>
            <span>
              <time>{published}</time>
            </span>
            {catName ? <span>{catName}</span> : null}
            <span className="inline-flex items-center gap-1">
              <ClockIcon className="size-3.5" aria-hidden />
              约 {readMin} 分钟
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <EyeIcon className="size-3.5" aria-hidden />
              {article.viewCount ?? 0}
              <span className="sr-only">次阅读</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <HeartIcon className="size-3.5" aria-hidden />
              {article.likeCount ?? 0}
              <span className="sr-only">次点赞</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageCircleIcon className="size-3.5" aria-hidden />
              {article.commentCount ?? 0}
              <span className="sr-only">条评论</span>
            </span>
            {isOwner && (
              <span>
                <a href={editHref} {...BLOG_NEW_TAB_PROPS}>
                  编辑
                </a>
              </span>
            )}
          </div>
          {article.tags && article.tags.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {article.tags.map((t) => (
                <Link
                  key={t}
                  to={`/blog/${username}?tag=${encodeURIComponent(t)}`}
                  className="rounded-full border border-[var(--main-border-color)] px-2.5 py-0.5 text-xs text-[var(--text-muted-color)] no-underline hover:border-[var(--link-color)] hover:text-[var(--link-color)]"
                >
                  {t}
                </Link>
              ))}
            </div>
          ) : null}
        </header>
        {unlockBlock}
        {bodyBlock}
        {likeBlock}
        {shareBlock}
        {relatedBlock}
        {commentsBlock}
        {reportDialog}
      </article>
    )
  }

  if (isMizuki) {
    return (
      <div className="flex flex-col gap-4">
        <article className="mz-article">
          <header>
            <h1>
              {article.title}
            </h1>
            <div className="mz-article-meta">
              <span>
                <Link to={`/blog/${username}`}>@{username}</Link>
              </span>
              <span>
                <time>{published}</time>
              </span>
              {catName ? <span>{catName}</span> : null}
              <span className="inline-flex items-center gap-1">
                <ClockIcon className="size-3.5" aria-hidden />
                约 {readMin} 分钟
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <EyeIcon className="size-3.5" aria-hidden />
                {article.viewCount ?? 0}
                <span className="sr-only">次阅读</span>
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <HeartIcon className="size-3.5" aria-hidden />
                {article.likeCount ?? 0}
                <span className="sr-only">次点赞</span>
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <MessageCircleIcon className="size-3.5" aria-hidden />
                {article.commentCount ?? 0}
                <span className="sr-only">条评论</span>
              </span>
              {isOwner && (
                <span>
                  <a href={editHref} {...BLOG_NEW_TAB_PROPS}>
                    编辑
                  </a>
                </span>
              )}
            </div>
            {article.tags && article.tags.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {article.tags.map((t) => (
                  <Link
                    key={t}
                    to={`/blog/${username}?tag=${encodeURIComponent(t)}`}
                    className="rounded-full bg-[var(--mz-btn-bg)] px-2.5 py-0.5 text-xs text-[var(--mz-text-50)] no-underline hover:text-[var(--mz-primary)]"
                  >
                    {t}
                  </Link>
                ))}
              </div>
            ) : null}
          </header>
          {unlockBlock}
          {bodyBlock}
          {likeBlock}
          {shareBlock}
        </article>
        {relatedBlock}
        {commentsBlock}
        {reportDialog}
      </div>
    )
  }

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Link to={`/blog/${username}`} className="hover:text-foreground">
            @{username}
          </Link>
          <span aria-hidden>·</span>
          <time>{published}</time>
          {catName ? (
            <>
              <span aria-hidden>·</span>
              <span>{catName}</span>
            </>
          ) : null}
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1">
            <ClockIcon className="size-3.5" aria-hidden />约 {readMin} 分钟
          </span>
          {isOwner && (
            <Button variant="link" size="sm" className="h-auto p-0" asChild>
              <a href={editHref} {...BLOG_NEW_TAB_PROPS}>
                编辑
              </a>
            </Button>
          )}
        </div>
        {article.tags && article.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {article.tags.map((t) => (
              <Link
                key={t}
                to={`/blog/${username}?tag=${encodeURIComponent(t)}`}
                className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-foreground"
              >
                {t}
              </Link>
            ))}
          </div>
        ) : null}
        <h1
          className="text-3xl font-bold tracking-tight"
        >
          {article.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <EyeIcon className="size-4" aria-hidden />
            {article.viewCount ?? 0} 阅读
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <HeartIcon className="size-4" aria-hidden />
            {article.likeCount ?? 0} 赞
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <MessageCircleIcon className="size-4" aria-hidden />
            {article.commentCount ?? 0} 评论
          </span>
        </div>
      </header>

      {unlockBlock}
      {bodyBlock}
      {likeBlock}
      {shareBlock}
      {relatedBlock}
      {commentsBlock}
      {reportDialog}
    </article>
  )
}
