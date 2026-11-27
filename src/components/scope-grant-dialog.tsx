import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { listAllGroups } from '@/api/group'
import { listScopes, listSquads, setScopes } from '@/api/squad'
import type { ScopeGrant, SquadInfo } from '@shared/api'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

type Props = {
  open: boolean
  onOpenChange: (o: boolean) => void
  orgId: number
  userId: number
  userName: string
}

/**
 * 为教练/队长设置管理范围：全组织或指定分组/分队。
 */
export function ScopeGrantDialog({
  open,
  onOpenChange,
  orgId,
  userId,
  userName,
}: Props) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [groups, setGroups] = useState<Array<{ id: number; name: string }>>([])
  const [squads, setSquads] = useState<SquadInfo[]>([])
  const [mode, setMode] = useState<'all' | 'custom'>('all')
  const [selected, setSelected] = useState<ScopeGrant[]>([])

  const groupNameById = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups],
  )

  useEffect(() => {
    if (!open || !userId) return
    let cancelled = false
    setLoading(true)
    void (async () => {
      const [g, s, sc] = await Promise.all([
        listAllGroups(),
        listSquads({ orgId }),
        listScopes({ orgId, userId }),
      ])
      if (cancelled) return
      setLoading(false)
      if (g.success && g.data?.list) {
        setGroups(g.data.list.map((x) => ({ id: Number(x.id), name: x.name || `#${x.id}` })))
      }
      if (s.success && s.data) setSquads(s.data)
      if (sc.success && sc.data) {
        setSelected(sc.data)
        setMode(sc.data.length > 0 ? 'custom' : 'all')
      } else {
        setSelected([])
        setMode('all')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, orgId, userId])

  function toggle(grant: ScopeGrant) {
    setSelected((prev) => {
      const exists = prev.some(
        (p) => p.scopeType === grant.scopeType && p.scopeId === grant.scopeId,
      )
      if (exists) {
        return prev.filter(
          (p) => !(p.scopeType === grant.scopeType && p.scopeId === grant.scopeId),
        )
      }
      return [...prev, grant]
    })
  }

  function isOn(type: 'group' | 'squad', id: number) {
    return selected.some((p) => p.scopeType === type && p.scopeId === id)
  }

  async function save() {
    const grants = mode === 'all' ? [] : selected
    setSaving(true)
    const res = await setScopes({ orgId, userId, grants })
    setSaving(false)
    if (!res.success) {
      toast.error(res.message || '保存失败')
      return
    }
    toast.success(
      grants.length === 0
        ? '已设为全组织可见'
        : `已限制为 ${grants.length} 个范围`,
    )
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85vh] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>管理范围 · {userName}</DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <ToggleGroup
              type="single"
              variant="outline"
              value={mode}
              onValueChange={(v) => {
                if (v === 'all' || v === 'custom') setMode(v)
              }}
              aria-label="管理范围模式"
              className="w-full"
            >
              <ToggleGroupItem value="all" className="flex-1">
                全组织
              </ToggleGroupItem>
              <ToggleGroupItem value="custom" className="flex-1">
                指定分组 / 分队
              </ToggleGroupItem>
            </ToggleGroup>

            {mode === 'custom' ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">分组</p>
                  <div className="flex flex-col gap-1.5">
                    {groups.length === 0 ? (
                      <p className="text-xs text-muted-foreground">暂无分组</p>
                    ) : (
                      groups.map((g) => {
                        const id = `scope-group-${g.id}`
                        return (
                          <Field
                            key={g.id}
                            orientation="horizontal"
                            className="rounded-md border px-3 py-2"
                          >
                            <Checkbox
                              id={id}
                              checked={isOn('group', g.id)}
                              onCheckedChange={() =>
                                toggle({ scopeType: 'group', scopeId: g.id })
                              }
                            />
                            <FieldLabel htmlFor={id} className="flex-1 cursor-pointer font-normal">
                              {g.name}
                            </FieldLabel>
                          </Field>
                        )
                      })
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">分队</p>
                  <div className="flex flex-col gap-1.5">
                    {squads.length === 0 ? (
                      <p className="text-xs text-muted-foreground">暂无分队</p>
                    ) : (
                      squads.map((s) => {
                        const id = `scope-squad-${s.id}`
                        const gName = groupNameById.get(s.groupId)
                        return (
                          <Field
                            key={s.id}
                            orientation="horizontal"
                            className="rounded-md border px-3 py-2"
                          >
                            <Checkbox
                              id={id}
                              checked={isOn('squad', s.id)}
                              onCheckedChange={() =>
                                toggle({ scopeType: 'squad', scopeId: s.id })
                              }
                            />
                            <FieldLabel htmlFor={id} className="flex-1 cursor-pointer font-normal">
                              <span>{s.name}</span>
                              {gName ? (
                                <span className="ml-2 text-xs text-muted-foreground">
                                  {gName}
                                </span>
                              ) : null}
                            </FieldLabel>
                          </Field>
                        )
                      })
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button type="button" disabled={saving || loading} onClick={() => void save()}>
            {saving ? <Spinner data-icon="inline-start" /> : null}
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
