import { useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  ClipboardPasteIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  ImageIcon,
  CompassIcon,
  BookOpenIcon,
  CameraIcon,
} from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { PageShell } from '@/components/page-shell'
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  animateHoverTransformIn,
  animateHoverTransformOut,
  MOTION,
} from '@/lib/motion'

type LinkItem = {
  title: string
  desc: string
  icon: typeof ClipboardPasteIcon
} & (
  | { kind: 'internal'; to: string }
  | { kind: 'external'; href: string }
)

const tools: LinkItem[] = [
  {
    kind: 'internal',
    to: '/tools/paste',
    title: '粘贴板',
    desc: '生成链接分享代码或文本。',
    icon: ClipboardPasteIcon,
  },
  {
    kind: 'internal',
    to: '/tools/code-image',
    title: '代码转图片',
    desc: '将代码导出为图片。',
    icon: CameraIcon,
  },
  {
    kind: 'external',
    href: 'https://guadart.fun/',
    title: 'Guadart 生图站',
    desc: '绘图站，支持多种模型。',
    icon: ImageIcon,
  },
]

const friendLinks: LinkItem[] = [
  {
    kind: 'external',
    href: 'https://xcpc.link/',
    title: 'XCPC Link',
    desc: '算法竞赛资源导航。',
    icon: CompassIcon,
  },
  {
    kind: 'external',
    href: 'https://acmer.info/',
    title: 'ACMer.info',
    desc: '竞赛选手导航站。',
    icon: BookOpenIcon,
  },
]

function LinkCard({
  item,
  isLogin,
}: {
  item: LinkItem
  isLogin: boolean
}) {
  const chevronRef = useRef<SVGSVGElement>(null)

  const onEnter = () => {
    const el = chevronRef.current
    if (el) animateHoverTransformIn(el, { x: MOTION.hover.chevronX })
  }
  const onLeave = () => {
    const el = chevronRef.current
    if (el) animateHoverTransformOut(el)
  }

  const body = (
    <Card className="py-4 transition-colors group-hover:border-primary/40 group-hover:bg-muted/30">
      <CardHeader className="flex flex-row items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <item.icon className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base">{item.title}</CardTitle>
          <CardDescription className="mt-0.5">{item.desc}</CardDescription>
        </div>
        {item.kind === 'external' ? (
          <ExternalLinkIcon
            ref={chevronRef}
            className="size-4 shrink-0 text-muted-foreground will-change-transform"
            aria-hidden="true"
          />
        ) : (
          <ChevronRightIcon
            ref={chevronRef}
            className="size-4 shrink-0 text-muted-foreground will-change-transform"
            aria-hidden="true"
          />
        )}
      </CardHeader>
    </Card>
  )

  if (item.kind === 'external') {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        className="group block"
        onPointerEnter={onEnter}
        onPointerLeave={onLeave}
      >
        {body}
      </a>
    )
  }

  // 站内工具需登录；外链可直接打开
  const to = isLogin
    ? item.to
    : `/login?redirect=${encodeURIComponent(item.to)}`

  return (
    <Link
      to={to}
      className="group block"
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      {body}
    </Link>
  )
}

function Section({
  title,
  headingAs = 'h2',
  items,
  isLogin,
}: {
  title: string
  headingAs?: 'h1' | 'h2'
  items: LinkItem[]
  isLogin: boolean
}) {
  const Heading = headingAs
  return (
    <section className="flex flex-col gap-3">
      <Heading className="text-lg font-semibold">{title}</Heading>
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <LinkCard
            key={item.kind === 'internal' ? item.to : item.href}
            item={item}
            isLogin={isLogin}
          />
        ))}
      </div>
    </section>
  )
}

export function ToolsHub() {
  const { isLogin } = useAuth()

  return (
    <PageShell className="mx-auto w-full max-w-2xl gap-8 p-6">
      <Section
        title="工具"
        headingAs="h1"
        items={tools}
        isLogin={isLogin}
      />
      <Section
        title="友情链接"
        items={friendLinks}
        isLogin={isLogin}
      />
    </PageShell>
  )
}
