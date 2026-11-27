import { useOutletContext } from 'react-router-dom'
import { MarkdownBody } from '@/components/markdown-body'
import type { BlogOutletContext } from '@/layouts/BlogLayout'

export function BlogAboutPage() {
  const { username, author, theme } = useOutletContext<BlogOutletContext>()
  const name = author?.name || username
  const showHandle = Boolean(author?.name && author.name !== username)
  const custom = theme.aboutMd.trim()

  if (custom) {
    if (theme.themeId === 'chirpy') {
      return (
        <article className="chirpy-article px-1 pt-6">
          <header>
            <h1>关于</h1>
          </header>
          <div className="chirpy-prose">
            <MarkdownBody content={custom} enableLightbox />
          </div>
        </article>
      )
    }
    if (theme.themeId === 'mizuki') {
      return (
        <article className="mz-article">
          <h1>关于</h1>
          <div className="mz-prose">
            <MarkdownBody content={custom} enableLightbox />
          </div>
        </article>
      )
    }
    return (
      <div className="mx-auto max-w-2xl rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="mb-4 text-xl font-semibold">关于</h1>
        <MarkdownBody content={custom} enableLightbox />
      </div>
    )
  }

  if (theme.themeId === 'chirpy') {
    return (
      <article className="chirpy-article px-1 pt-6">
        <header>
          <h1>关于</h1>
        </header>
        {/* 作者信息必须在 prose 外：.chirpy-prose img 的 width/height:auto 会盖掉 size-* */}
        <div className="mb-4 flex items-center gap-3">
          {author?.avatar ? (
            <img
              src={author.avatar}
              alt=""
              width={40}
              height={40}
              className="size-10 shrink-0 rounded-full object-cover"
              style={{ boxShadow: 'var(--avatar-border-color) 0 0 0 2px' }}
            />
          ) : (
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--sidebar-bg)] text-sm font-bold">
              {name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-lg font-semibold text-[var(--heading-color)]">
              {name}
            </p>
            {showHandle ? (
              <p className="text-sm text-[var(--text-muted-color)]">
                @{username}
              </p>
            ) : null}
          </div>
        </div>
        {theme.subtitle ? (
          <div className="chirpy-prose">
            <p>{theme.subtitle}</p>
          </div>
        ) : null}
      </article>
    )
  }

  if (theme.themeId === 'mizuki') {
    return (
      <article className="mz-article">
        <h1>关于</h1>
        {/* 作者信息必须在 prose 外：.mz-prose img 的 width/height:auto 会盖掉 size-* */}
        <div className="mb-4 flex items-center gap-3">
          {author?.avatar ? (
            <img
              src={author.avatar}
              alt=""
              width={40}
              height={40}
              className="size-10 shrink-0 rounded-[0.75rem] object-cover"
              style={{ boxShadow: '0 0 0 2px var(--mz-btn-bg)' }}
            />
          ) : (
            <div className="flex size-10 shrink-0 items-center justify-center rounded-[0.75rem] bg-[var(--mz-btn-bg)] text-sm font-bold text-[var(--mz-primary)]">
              {name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-lg font-semibold text-[var(--mz-text-90)]">
              {name}
            </p>
            {showHandle ? (
              <p className="text-sm text-[var(--mz-text-50)]">@{username}</p>
            ) : null}
          </div>
        </div>
        {theme.subtitle ? (
          <div className="mz-prose">
            <p>{theme.subtitle}</p>
          </div>
        ) : null}
      </article>
    )
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 rounded-xl border bg-card p-6 shadow-sm">
      <h1 className="text-xl font-semibold">关于</h1>
      <div className="flex items-center gap-3">
        {author?.avatar ? (
          <img
            src={author.avatar}
            alt=""
            className="size-12 rounded-full border object-cover"
          />
        ) : (
          <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-base font-semibold text-primary">
            {name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div>
          <p className="font-medium">{name}</p>
          {showHandle ? (
            <p className="text-sm text-muted-foreground">@{username}</p>
          ) : null}
        </div>
      </div>
      {theme.subtitle ? (
        <p className="text-muted-foreground">{theme.subtitle}</p>
      ) : null}
    </div>
  )
}
