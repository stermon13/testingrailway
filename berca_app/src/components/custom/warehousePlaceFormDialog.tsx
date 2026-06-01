'use client'
import {useEffect, useState} from 'react'
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter} from '@/components/ui/dialog'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import {Label} from '@/components/ui/label'
import type {MappedWarehousePlace} from '@/types/warehousePlace'

type MaterialOption = {id: string; beNumber: string; name: string | null; shortDescription: string}

interface WarehousePlaceFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: MappedWarehousePlace | null
  materials: MaterialOption[]
  onSave: (item: Partial<MappedWarehousePlace> & {id: string; materials?: {materialId: string; quantity: number}[]}) => Promise<void>
}

const inputStyles = 'bg-secondary border-border placeholder:text-muted-foreground/60 focus-visible:ring-accent'

const EMPTY: Partial<MappedWarehousePlace> & {id: string; materials?: {materialId: string; quantity: number}[]} = {
  id: '',
  abbreviation: '',
  place: '',
  shelf: '',
  column: '',
  layer: '',
  layerPlace: '',
  information: '',
  multipleMaterial: false,
  quantityInStock: 0,
  materials: [],
}

export function WarehousePlaceFormDialog({open, onOpenChange, item, materials, onSave}: WarehousePlaceFormDialogProps) {
  const isEditing = item !== null
  type FormMaterial = {materialId: string; quantity: number; beNumber?: string; name?: string | null; shortDescription?: string}
  type FormType = Omit<Partial<MappedWarehousePlace>, 'materials'> & {
    id: string
    materials?: FormMaterial[]
  }

  const makeForm = (): FormType =>
    item
      ? ({
          ...item,
          materials: item.materials
            ? item.materials.map(m => ({
                materialId: m.materialId,
                quantity: m.quantity,
                beNumber: m.beNumber,
                name: m.name,
                shortDescription: m.shortDescription,
              }))
            : [],
        } as FormType)
      : ({...EMPTY, id: crypto.randomUUID()} as FormType)

  const [form, setForm] = useState<FormType>(makeForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('')
  const [selectedQuantity, setSelectedQuantity] = useState<number>(0)

  useEffect(() => {
    if (open) {
      setForm(makeForm())
      setError(null)
    }
  }, [open, item?.id])

  function update<K extends keyof FormType>(field: K, value: FormType[K]) {
    setForm(prev => ({...prev, [field]: value}))
  }

  function addMaterialAssignment() {
    if (!selectedMaterialId) return
    const qty = Number(selectedQuantity) || 0
    const mat = materials.find(m => m.id === selectedMaterialId)
    setForm(prev => {
      const existing = prev.materials ?? []
      // replace if exists
      const idx = existing.findIndex(m => m.materialId === selectedMaterialId)
      const next = [...existing]
      const newEntry: FormMaterial = {
        materialId: selectedMaterialId,
        quantity: Math.max(0, qty),
        beNumber: mat?.beNumber ?? undefined,
        name: mat?.name ?? null,
        shortDescription: mat?.shortDescription ?? undefined,
      }
      if (idx >= 0) next[idx] = newEntry
      else next.push(newEntry)
      return {...prev, materials: next}
    })
    setSelectedMaterialId('')
    setSelectedQuantity(0)
  }

  function removeMaterialAssignment(materialId: string) {
    setForm(prev => ({...prev, materials: (prev.materials ?? []).filter(m => m.materialId !== materialId)}))
  }

  function updateMaterialQuantity(materialId: string, quantity: number) {
    setForm(prev => ({
      ...prev,
      materials: (prev.materials ?? []).map(m => (m.materialId === materialId ? {...m, quantity: Math.max(0, quantity)} : m)),
    }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      // Build payload for onSave: only include materialId + quantity for persistence
      const payload: Partial<MappedWarehousePlace> & {id: string; materials?: {materialId: string; quantity: number}[]} = {
        ...form,
        materials: form.materials?.map(m => ({materialId: m.materialId, quantity: m.quantity})),
      } as any
      await onSave(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong, please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-foreground">
            {isEditing ? 'Edit Warehouse Place' : 'New Warehouse Place'}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? `Editing place: ${item.abbreviation ?? item.id}`
              : 'Register a new warehouse storage location.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Abbreviation + Material Number (BE/IOS) */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-abbreviation" className="text-xs text-muted-foreground">
                Abbreviation *
              </Label>
              <Input
                id="wp-abbreviation"
                className={inputStyles}
                value={form.abbreviation ?? ''}
                onChange={e => update('abbreviation', e.target.value)}
                placeholder="e.g. W140C800R70"
                required
              />
            </div>
              <div className="flex flex-col gap-2">
                <Label className="text-xs text-muted-foreground">Materials</Label>

                <div className="flex items-center gap-2">
                  <select
                    className="bg-secondary border-border px-2 py-1 rounded-md"
                    value={selectedMaterialId}
                    onChange={e => setSelectedMaterialId(e.target.value)}>
                    <option value="">Select material...</option>
                    {materials.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.beNumber} {m.name ? `· ${m.name}` : `· ${m.shortDescription}`}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    className="w-24 bg-secondary border-border px-2 py-1 rounded-md"
                    value={selectedQuantity}
                    onChange={e => setSelectedQuantity(Number(e.target.value))}
                  />
                  <Button type="button" onClick={addMaterialAssignment} disabled={!selectedMaterialId}>
                    Add
                  </Button>
                </div>

                {(form.materials && form.materials.length > 0) ? (
                  <div className="flex flex-col gap-2 mt-2">
                    {(form.materials ?? []).map(m => {
                      const mat = materials.find(x => x.id === m.materialId)
                      return (
                        <div key={m.materialId} className="flex items-center gap-2 rounded-md border border-border bg-secondary/30 p-2">
                          <div className="text-sm">{mat ? `${mat.beNumber} · ${mat.name ?? mat.shortDescription}` : m.materialId}</div>
                          <input
                            type="number"
                            min={0}
                            value={m.quantity}
                            onChange={e => updateMaterialQuantity(m.materialId, Number(e.target.value))}
                            className="w-24 bg-secondary border-border px-2 py-1 rounded-md"
                          />
                          <Button type="button" variant="destructive" onClick={() => removeMaterialAssignment(m.materialId)}>
                            Remove
                          </Button>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Material assignments are shown on the inventory and material screens. {materials.length > 0 ? ` ${materials.length} material option(s) are available.` : ''}
                  </p>
                )}
              </div>
          </div>

          {/* Warehouse */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="wp-place" className="text-xs text-muted-foreground">
              Warehouse
            </Label>
            <Input
              id="wp-place"
              className={inputStyles}
              value={form.place ?? ''}
              onChange={e => update('place', e.target.value)}
              placeholder="e.g. Warehouse A"
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border bg-secondary/20 px-3 py-2">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="wp-multipleMaterial" className="text-xs text-muted-foreground">
                Multiple materials
              </Label>
              <p className="text-xs text-muted-foreground/80">Allow more than one material to share this location.</p>
            </div>
            <input
              id="wp-multipleMaterial"
              type="checkbox"
              checked={form.multipleMaterial ?? false}
              onChange={e => update('multipleMaterial', e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
          </div>

          {/* X + Y */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-x" className="text-xs text-muted-foreground">
                X
              </Label>
              <Input
                id="wp-x"
                className={inputStyles}
                value={form.shelf ?? ''}
                onChange={e => update('shelf', e.target.value)}
                placeholder="e.g. Shelf 1"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-y" className="text-xs text-muted-foreground">
                Y
              </Label>
              <Input
                id="wp-y"
                className={inputStyles}
                value={form.column ?? ''}
                onChange={e => update('column', e.target.value)}
                placeholder="e.g. Column B"
              />
            </div>
          </div>

          {/* Z */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="wp-z" className="text-xs text-muted-foreground">
              Z
            </Label>
            <Input
              id="wp-z"
              className={inputStyles}
              value={form.layer ?? ''}
              onChange={e => update('layer', e.target.value)}
              placeholder="e.g. Layer 2"
            />
          </div>

          {/*
          Legacy location fields kept as fallback for later use:

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-place" className="text-xs text-muted-foreground">
                Place
              </Label>
              <Input
                id="wp-place"
                className={inputStyles}
                value={form.place ?? ''}
                onChange={e => update('place', e.target.value)}
                placeholder="e.g. Warehouse A"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-shelf" className="text-xs text-muted-foreground">
                Shelf
              </Label>
              <Input
                id="wp-shelf"
                className={inputStyles}
                value={form.shelf ?? ''}
                onChange={e => update('shelf', e.target.value)}
                placeholder="e.g. Shelf 1"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-shelf" className="text-xs text-muted-foreground">
                Shelf
              </Label>
              <Input
                id="wp-shelf"
                className={inputStyles}
                value={form.shelf ?? ''}
                onChange={e => update('shelf', e.target.value)}
                placeholder="e.g. Shelf 1"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-column" className="text-xs text-muted-foreground">
                Column
              </Label>
              <Input
                id="wp-column"
                className={inputStyles}
                value={form.column ?? ''}
                onChange={e => update('column', e.target.value)}
                placeholder="e.g. Column B"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-layer" className="text-xs text-muted-foreground">
                Layer
              </Label>
              <Input
                id="wp-layer"
                className={inputStyles}
                value={form.layer ?? ''}
                onChange={e => update('layer', e.target.value)}
                placeholder="e.g. Layer 2"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="wp-layerPlace" className="text-xs text-muted-foreground">
                Layer Place
              </Label>
              <Input
                id="wp-layerPlace"
                className={inputStyles}
                value={form.layerPlace ?? ''}
                onChange={e => update('layerPlace', e.target.value)}
                placeholder="e.g. Position 3"
              />
            </div>
          </div>
          */}

          {/* Quantity in Stock is computed from inventory structure; managed per-material assignments. */}

          {/* Information */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="wp-information" className="text-xs text-muted-foreground">
              Information
            </Label>
            <Input
              id="wp-information"
              className={inputStyles}
              value={form.information ?? ''}
              onChange={e => update('information', e.target.value)}
              placeholder="Additional notes..."
            />
          </div>

          <DialogFooter className="pt-2 flex-col gap-2">
            {error && <p className="text-sm text-destructive w-full">{error}</p>}
            <div className="flex justify-end gap-2 w-full">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : isEditing ? 'Save changes' : 'Create place'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
