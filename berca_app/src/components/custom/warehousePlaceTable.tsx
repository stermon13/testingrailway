'use client'
import {useState} from 'react'
import {Search, Plus, Pencil, Trash2, ChevronUp, ChevronDown} from 'lucide-react'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table'
import {TableCsvActions} from '@/components/custom/tableCsvActions'
import {getCsvValue, type CsvRow} from '@/lib/csv'
import {WarehousePlaceFormDialog} from '@/components/custom/warehousePlaceFormDialog'
import type {MappedWarehousePlace} from '@/types/warehousePlace'
import {
  createWarehousePlaceAction,
  updateWarehousePlaceAction,
  deleteWarehousePlaceAction,
} from '@/serverFunctions/warehousePlaces'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
/* type SortField = 'abbreviation' | 'beNumber' | 'place' | 'quantityInStock'*/
type SortField = 'abbreviation' | 'place' | 'xCoordinate' | 'yCoordinate' | 'zCoordinate'
/* | 'quantityInStock' */
type SortDir = 'asc' | 'desc'
type FilterStatus = 'all' | 'active' | 'deleted'

function SortIcon({field, sortField, sortDir}: {field: SortField; sortField: SortField; sortDir: SortDir}) {
  if (sortField !== field) return null
  return sortDir === 'asc' ? (
    <ChevronUp className="inline h-3.5 w-3.5 ml-1" />
  ) : (
    <ChevronDown className="inline h-3.5 w-3.5 ml-1" />
  )
}

function csvErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  return 'Could not create warehouse place.'
}

function formatMaterialSummary(item: MappedWarehousePlace) {
  if (!item.materials || item.materials.length === 0) return '—'

  return item.materials
    .map(material => {
      const label = material.name ?? material.shortDescription
      return `${material.beNumber}${label ? ` · ${label}` : ''}${material.quantity ? ` (${material.quantity})` : ''}`
    })
    .join(' | ')
}

interface WarehousePlaceTableProps {
  initialItems: MappedWarehousePlace[]
  materials: {id: string; beNumber: string; name: string | null; shortDescription: string}[]
}

export function WarehousePlaceTable({initialItems, materials}: WarehousePlaceTableProps) {
  const [items, setItems] = useState(initialItems)
  const [search, setSearch] = useState('')

  const [sortField, setSortField] = useState<SortField>('abbreviation')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<MappedWarehousePlace | null>(null)
  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const filtered = items
    .filter(i => {
      if (!search) return true
      const q = search.toLowerCase()
      return (
        (i.abbreviation ?? '').toLowerCase().includes(q) ||
        (i.place ?? '').toLowerCase().includes(q) ||
        (i.shelf ?? '').toLowerCase().includes(q) ||
        (i.column ?? '').toLowerCase().includes(q) ||
        (i.layer ?? '').toLowerCase().includes(q) ||
        (i.layerPlace ?? '').toLowerCase().includes(q) ||
        (i.information ?? '').toLowerCase().includes(q)
      )
    })
    .filter(m => {
      if (filterStatus === 'active') return !m.deleted
      if (filterStatus === 'deleted') return m.deleted
      return true
    })
    /*.sort((a, b) => {
      const aVal = String(a[sortField] ?? '')
      const bVal = String(b[sortField] ?? '')
      return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal)
    })*/
    .sort((a, b) => {
      const sortValue = (item: MappedWarehousePlace) => {
        switch (sortField) {
          case 'xCoordinate':
            return String(item.shelf ?? '')
          case 'yCoordinate':
            return String(item.column ?? '')
          case 'zCoordinate':
            return String(item.layer ?? '')
          default:
            return String(item[sortField] ?? '')
        }
      }

      const aVal = sortValue(a)
      const bVal = sortValue(b)
      return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal)
    })

  async function handleSave(form: Partial<MappedWarehousePlace> & {id: string; materials?: {materialId: string; quantity: number}[]}) {
    const savedItem: MappedWarehousePlace = {
      id: form.id,
      abbreviation: form.abbreviation ?? '',
      place: form.place || null,
      shelf: form.shelf || null,
      column: form.column || null,
      layer: form.layer || null,
      layerPlace: form.layerPlace || null,
      information: form.information || null,
      multipleMaterial: form.multipleMaterial ?? false,
      quantityInStock: editingItem?.quantityInStock ?? 0,
      createdAt: editingItem?.createdAt ?? new Date().toISOString(),
      createdBy: editingItem?.createdBy ?? '',
      createdByName: editingItem?.createdByName ?? '',
      deleted: false,
      deletedAt: null,
      deletedBy: null,
      materials: form.materials
        ? form.materials.map(m => {
            const mat = materials.find(x => x.id === m.materialId)
            return {
              materialId: m.materialId,
              beNumber: mat?.beNumber ?? '',
              name: mat?.name ?? null,
              shortDescription: mat?.shortDescription ?? '',
              quantity: m.quantity,
            }
          })
        : undefined,
    }

    if (editingItem) {
      await updateWarehousePlaceAction({
        id: form.id,
        abbreviation: form.abbreviation || undefined,
        place: form.place || undefined,
        shelf: form.shelf || undefined,
        column: form.column || undefined,
        layer: form.layer || undefined,
        layerPlace: form.layerPlace || undefined,
        information: form.information || undefined,
        multipleMaterial: form.multipleMaterial ?? false,
        materials: form.materials?.map(m => ({materialId: m.materialId, quantity: m.quantity})),
      })
      setItems(prev => prev.map(item => (item.id === form.id ? savedItem : item)))
    } else {
      await createWarehousePlaceAction({
        id: form.id,
        abbreviation: form.abbreviation ?? '',
        place: form.place || undefined,
        shelf: form.shelf || undefined,
        column: form.column || undefined,
        layer: form.layer || undefined,
        layerPlace: form.layerPlace || undefined,
        information: form.information || undefined,
        multipleMaterial: form.multipleMaterial ?? false,
        materials: form.materials?.map(m => ({materialId: m.materialId, quantity: m.quantity})),
      })
      setItems(prev => [savedItem, ...prev])
    }
    // If materials were provided, refresh the page so server-side relations are re-fetched
    // and the UI shows canonical material labels coming from the DB.
    const shouldReload = !!(form.materials && form.materials.length > 0)
    setDialogOpen(false)
    setEditingItem(null)
    if (shouldReload) window.location.reload()
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this warehouse place?')) return
    await deleteWarehousePlaceAction({id})
    setItems(prev => prev.filter(item => item.id !== id))
  }

  async function handleUploadCsv(rows: CsvRow[]) {
    if (rows.length === 0) {
      window.alert('The selected CSV file does not contain rows.')
      return
    }

    const errors: string[] = []
    let created = 0

    for (const [index, row] of rows.entries()) {
      const rowNumber = index + 2
      const abbreviation = getCsvValue(row, ['Abbreviation', 'abbreviation'])

      if (!abbreviation) {
        errors.push(`Row ${rowNumber}: Abbreviation is required.`)
        continue
      }

      const quantityValue = getCsvValue(row, ['Qty In Stock', 'Quantity In Stock', 'quantityInStock'])
      const quantityInStock = quantityValue ? Number(quantityValue) : 0

      if (!Number.isFinite(quantityInStock) || quantityInStock < 0) {
        errors.push(`Row ${rowNumber}: Quantity in stock is invalid.`)
        continue
      }

      try {
        const multipleMaterialValue = getCsvValue(row, ['Multiple Material', 'multipleMaterial'])
        await createWarehousePlaceAction({
          id: crypto.randomUUID(),
          abbreviation,
          beNumber: getCsvValue(row, ['Material Number (BE/IOS)', 'BE Number', 'beNumber']) || undefined,
          multipleMaterial:
            multipleMaterialValue == null ? false : ['true', '1', 'yes', 'y'].includes(multipleMaterialValue.toLowerCase()),
          place: getCsvValue(row, ['Warehouse', 'Warehouse Place', 'Place', 'place']) || undefined,
          shelf: getCsvValue(row, ['X', 'Shelf', 'shelf']) || undefined,
          column: getCsvValue(row, ['Y', 'Column', 'column']) || undefined,
          layer: getCsvValue(row, ['Z', 'Layer', 'layer']) || undefined,
          layerPlace: getCsvValue(row, ['Layer Place', 'layerPlace']) || undefined,
          information: getCsvValue(row, ['Information', 'information']) || undefined,
        })
        created += 1
      } catch (error) {
        errors.push(`Row ${rowNumber}: ${csvErrorMessage(error)}`)
      }
    }

    if (created > 0) {
      window.location.reload()
    }

    window.alert(
      errors.length > 0
        ? `Created ${created} warehouse place(s). ${errors.slice(0, 5).join(' ')}${
            errors.length > 5 ? ` +${errors.length - 5} more error(s).` : ''
          }`
        : `Created ${created} warehouse place(s).`,
    )
  }

  const columns: {key: SortField; label: string}[] = [
    {key: 'abbreviation', label: 'Abbreviation'},
    {key: 'place', label: 'Warehouse'},
    {key: 'xCoordinate', label: 'X'},
    {key: 'yCoordinate', label: 'Y'},
    {key: 'zCoordinate', label: 'Z'},
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-50">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 bg-secondary border-border"
            placeholder="Search places..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Select value={filterStatus} onValueChange={v => setFilterStatus(v as FilterStatus)}>
          <SelectTrigger className="w-30 bg-secondary border-border">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Not deleted</SelectItem>
            <SelectItem value="deleted">Deleted</SelectItem>
          </SelectContent>
        </Select>
        <TableCsvActions filename="warehouse-place-table.csv" onUpload={handleUploadCsv} />
        <Button
          onClick={() => {
            setEditingItem(null)
            setDialogOpen(true)
          }}
          className="flex items-center gap-2">
          <Plus className="h-4 w-4" />
          New place
        </Button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-secondary hover:bg-secondary">
              {columns.map(col => (
                <TableHead
                  key={col.key}
                  className="cursor-pointer select-none text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  onClick={() => handleSort(col.key)}>
                  {col.label}
                  <SortIcon field={col.key} sortField={sortField} sortDir={sortDir} />
                </TableHead>
              ))}
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Materials
              </TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Information
              </TableHead>
              <TableHead className="w-22.5 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length + 3} className="text-center text-muted-foreground py-10">
                  No warehouse places found
                </TableCell>
              </TableRow>
            ) : (
              filtered.map(item => (
                <TableRow key={item.id} className="hover:bg-secondary/50 transition-colors">
                  <TableCell className="text-sm font-medium">{item.abbreviation}</TableCell>
                  <TableCell className="text-sm">
                    {item.place ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {item.shelf ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {item.column ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {item.layer ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground max-w-80 truncate" title={formatMaterialSummary(item)}>
                    {item.materials && item.materials.length > 0 ? formatMaterialSummary(item) : <span className="text-muted-foreground">—</span>}
                    {item.multipleMaterial ? (
                      <span className="ml-2 inline-flex rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-foreground">
                        Multi
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground max-w-50 truncate" title={item.information ?? ''}>
                    {item.information ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => {
                          setEditingItem(item)
                          setDialogOpen(true)
                        }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:text-destructive"
                        onClick={() => handleDelete(item.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Showing {filtered.length} of {items.length} place{items.length !== 1 ? 's' : ''}
      </p>

      <WarehousePlaceFormDialog
        open={dialogOpen}
        onOpenChange={open => {
          setDialogOpen(open)
          if (!open) setEditingItem(null)
        }}
        item={editingItem}
        materials={materials}
        onSave={handleSave}
      />
    </div>
  )
}
