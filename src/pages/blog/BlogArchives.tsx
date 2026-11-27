import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { listBlogByUsername } from '@/api/blog'
import { Spinner } from '@/components/ui/spinner'
import type { BlogOutletContext } from '@/layouts/BlogLayout'
import type { BlogArticle } from '@shared/api'

type YearGroup = { year: number; items: { article: BlogArticle; month: number; day: number }[] }

type BlogListPage = Awaited<ReturnType<typeof listBlogByUsername>>

export async function loadAllBlogArticles(
  username: string,
  fetchPage: typeof listBlogByUsername = listBlogByUsername,
): Promise<{ list: BlogArticle[]; success: boolean; message: string }> {
  const pageSize = 50
  const first = await fetchPage({ username, page: 1, pageSize })
  if (!first.success || !first.data) {
    return { list: [], success: false, message: first.message }
  }

  const list = [...first.data.list]
  const total = Math.max(first.data.total, list.length)
  const pageCount = Math.ceil(total / pageSize)
  for (let page = 2; page <= pageCount; page += 1) {
    const next: BlogListPage = await fetchPage({ username, page, pageSize })
    if (!next.success || !next.data) {
      return { list, success: false, message: next.message }
    }
    list.push(...next.data.list)
    if (next.data.list.length === 0) break
  }
  return { list, success: true, message: first.message }
}

export function BlogArchivesPage() {
  const { username, theme } = useOutletContext<BlogOutletContext>()
  const [list, setList] = useState<BlogArticle[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const res = await loadAllBlogArticles(username)
      if (cancelled) return
      setList(res.list)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [username])

  const groups = useMemo(() => {
    const map = new Map<number, YearGroup['items']>()
    for (const a of list) {
      const ts = (a.publishedAt || a.createdAt) * 1000
      const d = new Date(ts)
      const year = d.getFullYear()
      const month = d.getMonth() + 1
      const day = d.getDate()
      if (!map.has(year)) map.set(year, [])
      map.get(year)!.push({ article: a, month, day })
    }
    return [...map.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([year, items]) => ({ year, items }))
  }, [list])

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="size-6" />
      </div>
    )
  }

  if (theme.themeId === 'mizuki') {
    return (
      <div className="mz-article" id="archives">
        <h1 className="mz-page-title">归档</h1>
        {groups.length === 0 ? (
          <div className="mz-empty">还没有文章</div>
        ) : (
          groups.map((g) => (
            <section key={g.year}>
              <h2 className="mz-archive-year">{g.year}</h2>
              <ul className="mz-archive-list">
                {g.items.map(({ article: a, month, day }) => (
                  <li key={a.id}>
                    <time className="date tabular-nums">
                      {String(month).padStart(2, '0')}/
                      {String(day).padStart(2, '0')}
                    </time>
                    <Link to={`/blog/${username}/${a.slug}`}>{a.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    )
  }

  if (theme.themeId === 'chirpy') {
    return (
      <div className="chirpy-archives" id="archives">
        <h1 className="mb-4 text-2xl font-bold text-[var(--heading-color)]">
          归档
        </h1>
        {groups.length === 0 ? (
          <div className="chirpy-empty">还没有文章</div>
        ) : (
          groups.map((g) => (
            <section key={g.year}>
              <h2 className="year">{g.year}</h2>
              <ul>
                {g.items.map(({ article: a, month, day }) => (
                  <li key={a.id}>
                    <time className="date tabular-nums">
                      {String(month).padStart(2, '0')}/
                      {String(day).padStart(2, '0')}
                    </time>
                    <Link to={`/blog/${username}/${a.slug}`}>{a.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">归档</h1>
      {groups.length === 0 ? (
        <div className="rounded-lg border border-dashed py-12 text-center text-muted-foreground">
          还没有文章
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.year} className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 font-semibold">{g.year}</h2>
            <ul className="flex flex-col gap-1 text-sm">
              {g.items.map(({ article: a, month, day }) => (
                <li key={a.id} className="flex gap-3">
                  <time className="w-12 shrink-0 tabular-nums text-muted-foreground">
                    {String(month).padStart(2, '0')}/
                    {String(day).padStart(2, '0')}
                  </time>
                  <Link
                    to={`/blog/${username}/${a.slug}`}
                    className="hover:text-primary"
                  >
                    {a.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
