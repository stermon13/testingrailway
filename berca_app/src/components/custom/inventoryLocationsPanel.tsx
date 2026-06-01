'use client'
import {useState} from 'react'
import {Trash2, Plus, Check, X, Pencil} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import type {MappedInventory, MappedInventoryStructure} from '@/types/inventory'
import {setInventoryStructureQuantityAction, deleteInventoryStructureAction} from '@/serverFunctions/inventoryStructure'

interface WarehousePlaceOption {
  id: string
  label: string
  abbreviation: string
}

interface InventoryLocationsPanelProps {
  item: MappedInventory
  warehousePlaces: WarehousePlaceOption[]
  onLocationsChange: (updated: MappedInventoryStructure[]) => void
}

interface EditState {
  warehousePlaceId: string
  quantity: number
}

export function InventoryLocationsPanel({item, warehousePlaces, onLocationsChange}: InventoryLocationsPanelProps) {
  const [editingPlaceId, setEditingPlaceId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState<number>(0)
  const [addingNew, setAddingNew] = useState(false)
  const [newPlaceId, setNewPlaceId] = useState('')
  const [newQty, setNewQty] = useState(0)
  const [saving, setSaving] = useState(false)

  const usedPlaceIds = new Set(item.locations.map(l => l.warehousePlaceId))
  const availablePlaces = warehousePlaces.filter(p => !usedPlaceIds.has(p.id))

  function startEdit(loc: MappedInventoryStructure) {
    setEditingPlaceId(loc.warehousePlaceId)
    setEditValue(loc.quantity)
  }

  function cancelEdit() {
    setEditingPlaceId(null)
  }

  async function saveEdit(loc: MappedInventoryStructure) {
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('materialId', item.materialId)
      fd.append('warehousePlaceId', loc.warehousePlaceId)
      fd.append('quantity', String(editValue))
      const result = await setInventoryStructureQuantityAction({success: false}, fd)
      if (!result.success) {
        alert('Could not update the location quantity.')
        return
      }
      onLocationsChange(
        item.locations.map(l => (l.warehousePlaceId === loc.warehousePlaceId ? {...l, quantity: editValue} : l)),
      )
      setEditingPlaceId(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(loc: MappedInventoryStructure) {
    if (!confirm(`Remove location "${loc.label}" from this material?`)) return
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('materialId', item.materialId)
      fd.append('warehousePlaceId', loc.warehousePlaceId)
      const result = await deleteInventoryStructureAction({success: false}, fd)
      if (!result.success) {
        alert('Could not remove the location link.')
        return
      }
      onLocationsChange(item.locations.filter(l => l.warehousePlaceId !== loc.warehousePlaceId))
    } finally {
      setSaving(false)
    }
  }

  async function handleAddNew() {
    if (!newPlaceId) return
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('materialId', item.materialId)
      fd.append('warehousePlaceId', newPlaceId)
      fd.append('quantity', String(newQty))
      const result = await setInventoryStructureQuantityAction({success: false}, fd)
      if (!result.success) {
        alert('Could not add the location.')
        return
      }
      const place = warehousePlaces.find(p => p.id === newPlaceId)
      if (place) {
        onLocationsChange([
          ...item.locations,
          {
            materialId: item.materialId,
            warehousePlaceId: newPlaceId,
            quantity: newQty,
            label: place.label,
            abbreviation: place.abbreviation,
          },
        ])
      }
      setAddingNew(false)
      setNewPlaceId('')
      setNewQty(0)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="px-6 py-3 border-t border-border/50">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Warehouse Locations</p>
        {!addingNew && availablePlaces.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs gap-1.5"
            onClick={() => setAddingNew(true)}
            disabled={saving}>
            <Plus className="h-3.5 w-3.5" />
            Add location
          </Button>
        )}
      </div>

      {/* Existing locations */}
      <div className="flex flex-col gap-1">
        {item.locations.length === 0 && !addingNew && (
          <p className="text-xs text-muted-foreground py-1">No warehouse locations linked to this material.</p>
        )}

        {item.locations.map(loc => (
          <div
            key={loc.warehousePlaceId}
            className="flex items-center gap-3 rounded-lg px-3 py-2 bg-secondary/40 group">
            {/* Location label */}
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium">{loc.label}</span>
              <span className="ml-2 text-xs text-muted-foreground font-mono">{loc.abbreviation}</span>
            </div>

            {/* Quantity */}
            {editingPlaceId === loc.warehousePlaceId ? (
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  className="h-7 w-24 text-sm bg-background border-border"
                  value={editValue}
                  min={0}
                  onChange={e => setEditValue(Number(e.target.value))}
                  autoFocus
                  onKeyDown={e => {
                    if (e.key === 'Enter') saveEdit(loc)
                    if (e.key === 'Escape') cancelEdit()
                  }}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-green-600 hover:text-green-600"
                  onClick={() => saveEdit(loc)}
                  disabled={saving}>
                  <Check className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={cancelEdit} disabled={saving}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-sm tabular-nums w-16 text-right">
                  <span className="font-semibold">{loc.quantity}</span>
                  <span className="text-muted-foreground ml-1 text-xs">units</span>
                </span>
                <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    title="Edit quantity"
                    onClick={() => startEdit(loc)}
                    disabled={saving}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-destructive hover:text-destructive"
                    title="Remove location link"
                    onClick={() => handleDelete(loc)}
                    disabled={saving}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Add new location row */}
        {addingNew && (
          <div className="flex items-center gap-3 rounded-lg px-3 py-2 bg-secondary/60 border border-border/60">
            <div className="flex-1">
              <Select value={newPlaceId} onValueChange={setNewPlaceId}>
                <SelectTrigger className="h-7 text-sm bg-background border-border">
                  <SelectValue placeholder="Select a location..." />
                </SelectTrigger>
                <SelectContent>
                  {availablePlaces.map(p => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                      <span className="ml-2 text-xs text-muted-foreground font-mono">{p.abbreviation}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input
              type="number"
              className="h-7 w-24 text-sm bg-background border-border"
              value={newQty}
              min={0}
              placeholder="Qty"
              onChange={e => setNewQty(Number(e.target.value))}
            />
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-green-600 hover:text-green-600"
              onClick={handleAddNew}
              disabled={saving || !newPlaceId}>
              <Check className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => {
                setAddingNew(false)
                setNewPlaceId('')
                setNewQty(0)
              }}
              disabled={saving}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
