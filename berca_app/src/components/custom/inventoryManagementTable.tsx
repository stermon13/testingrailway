'use client'
import {useState} from 'react'
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  AlertTriangle,
  RotateCcw,
  MapPin,
  ChevronRight,
} from 'lucide-react'
import {Input} from '@/components/ui/input'
import {Button} from '@/components/ui/button'
import {Badge} from '@/components/ui/badge'
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table'
import {TableCsvActions} from '@/components/custom/tableCsvActions'
import {getCsvValue, isTruthyCsvValue, normalizeCsvLookup, type CsvRow} from '@/lib/csv'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {InventoryManagementFormDialog} from './inventoryManagementFormDialog'
import {InventoryLocationsPanel} from './inventoryLocationsPanel'
import type {MappedInventory, MappedInventoryStructure} from '@/types/inventory'
import {
  createInventoryAction,
  updateInventoryAction,
  deleteInventoryAction,
  restoreInventoryAction,
} from '../../serverFunctions/inventoryManagement'
import React from 'react'

interface MaterialOption {
  id: string
  beNumber: string
  name: string | null
  shortDescription: string
}

interface WarehousePlaceOption {
  id: string
  label: string
  abbreviation: string
}

type SortField = 'beNumber' | 'shortDescription' | 'totalQuantityInStock' | 'materialName' | 'valid'
type SortDir = 'asc' | 'desc'
type FilterValid = 'all' | 'valid' | 'invalid'
type FilterDeleted = 'all' | 'deleted' | 'not-deleted'

function getActionErrorMessage(result: {errors?: Record<string, string[] | undefined>}): string {
  return Object.values(result.errors ?? {})
    .flat()
    .filter(Boolean)
    .join('\n')
}

function findMaterialOption(options: MaterialOption[], value: string) {
  if (!value) return null
  const normalized = normalizeCsvLookup(value)
  return (
    options.find(
      option =>
        option.id === value ||
        normalizeCsvLookup(option.beNumber) === normalized ||
        normalizeCsvLookup(option.shortDescription) === normalized ||
        normalizeCsvLookup(option.name ?? '') === normalized,
    ) ?? null
  )
}

function parseIntCsv(value: string, fallback = 0) {
  const parsed = Number.parseInt(value, 10)
  return Number.isNaN(parsed) ? fallback : parsed
}

function SortIcon({field, sortField, sortDir}: {field: SortField; sortField: SortField; sortDir: SortDir}) {
  if (sortField !== field) return null
  return sortDir === 'asc' ? (
    <ChevronUp className="inline h-3.5 w-3.5 ml-1" />
  ) : (
    <ChevronDown className="inline h-3.5 w-3.5 ml-1" />
  )
}

interface InventoryTableProps {
  initialItems: MappedInventory[]
  materials: MaterialOption[]
  warehousePlaces: WarehousePlaceOption[]
}

export function InventoryManagementTable({initialItems, materials, warehousePlaces}: InventoryTableProps) {
  const [items, setItems] = useState(initialItems)
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>('beNumber')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [filterValid, setFilterValid] = useState<FilterValid>('all')
  const [filterDeleted, setFilterDeleted] = useState<FilterDeleted>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<MappedInventory | null>(null)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  function toggleExpand(id: string) {
    setExpandedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const filtered = items
    .filter(i => {
      if (filterValid === 'valid') return i.valid
      if (filterValid === 'invalid') return !i.valid
      return true
    })
    .filter(i => {
      if (filterDeleted === 'not-deleted') return !i.deleted
      if (filterDeleted === 'deleted') return i.deleted
      return true
    })
    .filter(i => {
      if (!search) return true
      const q = search.toLowerCase()
      return (
        i.beNumber.toLowerCase().includes(q) ||
        i.shortDescription.toLowerCase().includes(q) ||
        (i.materialName ?? '').toLowerCase().includes(q) ||
        i.locations.some(l => l.label.toLowerCase().includes(q))
      )
    })
    .sort((a, b) => {
      const aVal = String(a[sortField] ?? '')
      const bVal = String(b[sortField] ?? '')
      return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal)
    })

  async function handleSave(form: Partial<MappedInventory> & {id: string}) {
    try {
      const fd = new FormData()
      Object.entries(form).forEach(([k, v]) => {
        if (v !== null && v !== undefined && k !== 'locations' && k !== 'totalQuantityInStock') fd.append(k, String(v))
      })
      const material = materials.find(m => m.id === form.materialId)
      const locations = editingItem?.locations ?? []
      const savedItem: MappedInventory = {
        id: form.id,
        materialId: form.materialId ?? '',
        beNumber: form.beNumber ?? material?.beNumber ?? '',
        shortDescription: form.shortDescription ?? material?.shortDescription ?? '',
        longDescription: form.longDescription ?? '',
        minQuantityInStock: form.minQuantityInStock ?? 0,
        maxQuantityInStock: form.maxQuantityInStock ?? 0,
        information: form.information ?? '',
        valid: form.valid ?? true,
        noValidDate: form.noValidDate ?? new Date().toISOString(),
        createdAt: editingItem?.createdAt ?? new Date().toISOString(),
        createdBy: editingItem?.createdBy ?? '',
        createdByName: editingItem?.createdByName ?? '',
        materialName: material?.name ?? editingItem?.materialName ?? null,
        materialDescription: material?.shortDescription ?? editingItem?.materialDescription ?? '',
        deleted: false,
        deletedAt: null,
        deletedBy: null,
        locations,
        totalQuantityInStock: locations.reduce((sum, l) => sum + l.quantity, 0),
      }
      if (editingItem) {
        const result = await updateInventoryAction({success: false}, fd)
        if (!result.success) {
          alert(getActionErrorMessage(result) || 'Could not update the inventory item.')
          return
        }
        setItems(prev => prev.map(item => (item.id === form.id ? savedItem : item)))
      } else {
        const result = await createInventoryAction({success: false}, fd)
        if (!result.success) {
          alert(getActionErrorMessage(result) || 'Could not create the inventory item.')
          return
        }
        setItems(prev => [{...savedItem, id: result.data?.id ?? savedItem.id}, ...prev])
      }
      setDialogOpen(false)
      setEditingItem(null)
    } catch (_e) {
      // handled by server actions
    }
  }

  async function handleUploadCsv(rows: CsvRow[]) {
    if (rows.length === 0) {
      alert('The selected CSV file does not contain rows.')
      return
    }
    const errors: string[] = []
    let created = 0
    for (const [index, row] of rows.entries()) {
      const rowNumber = index + 2
      const materialValue = getCsvValue(row, ['Material', 'Material Number', 'BE Number', 'materialId', 'beNumber'])
      const material = findMaterialOption(materials, materialValue)
      const shortDescription = getCsvValue(row, ['Description', 'Short Description', 'shortDescription'])
      if (!material) {
        errors.push(`Row ${rowNumber}: Material could not be matched.`)
        continue
      }
      const fd = new FormData()
      fd.append('id', crypto.randomUUID())
      fd.append('materialId', material.id)
      fd.append('beNumber', getCsvValue(row, ['BE Number', 'Material Number', 'beNumber']) || material.beNumber)
      fd.append('shortDescription', shortDescription || material.shortDescription)
      fd.append('longDescription', getCsvValue(row, ['Long Description', 'longDescription']))
      fd.append('minQuantityInStock', String(parseIntCsv(getCsvValue(row, ['Min', 'minQuantityInStock']))))
      fd.append('maxQuantityInStock', String(parseIntCsv(getCsvValue(row, ['Max', 'maxQuantityInStock']))))
      fd.append('information', getCsvValue(row, ['Information', 'Info', 'information']))
      fd.append(
        'valid',
        String(!getCsvValue(row, ['Valid', 'valid']) || isTruthyCsvValue(getCsvValue(row, ['Valid', 'valid']))),
      )
      fd.append('noValidDate', new Date().toISOString())
      const result = await createInventoryAction({success: false}, fd)
      if (!result.success) {
        errors.push(`Row ${rowNumber}: ${getActionErrorMessage(result) || 'Could not create inventory item.'}`)
        continue
      }
      created += 1
    }
    if (created > 0) window.location.reload()
    alert(
      errors.length
        ? `Created ${created} inventory item(s). ${errors.slice(0, 5).join(' ')}${
            errors.length > 5 ? ` +${errors.length - 5} more error(s).` : ''
          }`
        : `Created ${created} inventory item(s).`,
    )
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this inventory item?')) return
    const fd = new FormData()
    fd.append('id', id)
    await deleteInventoryAction({success: false}, fd)
    setItems(prev => prev.filter(item => item.id !== id))
  }

  async function handleRestore(id: string) {
    const fd = new FormData()
    fd.append('id', id)
    const result = await restoreInventoryAction({success: false}, fd)
    if (!result.success) {
      alert(getActionErrorMessage(result) || 'Could not restore the inventory item.')
      return
    }
    setItems(prev =>
      prev.map(item => (item.id === id ? {...item, deleted: false, deletedAt: null, deletedBy: null} : item)),
    )
  }

  function handleLocationsChange(materialId: string, updated: MappedInventoryStructure[]) {
    setItems(prev =>
      prev.map(item =>
        item.materialId === materialId
          ? {...item, locations: updated, totalQuantityInStock: updated.reduce((sum, l) => sum + l.quantity, 0)}
          : item,
      ),
    )
  }

  const columns: {key: SortField; label: string}[] = [
    {key: 'beNumber', label: 'Material Number (BE/IOS)'},
    {key: 'materialName', label: 'Material'},
    {key: 'shortDescription', label: 'Description'},
    {key: 'totalQuantityInStock', label: 'Total In Stock'},
    {key: 'valid', label: 'Status'},
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-50">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 bg-secondary border-border"
            placeholder="Search inventory..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Select value={filterDeleted} onValueChange={v => setFilterDeleted(v as FilterDeleted)}>
          <SelectTrigger className="w-36 bg-secondary border-border">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All records</SelectItem>
            <SelectItem value="deleted">Deleted</SelectItem>
            <SelectItem value="not-deleted">Not deleted</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterValid} onValueChange={v => setFilterValid(v as FilterValid)}>
          <SelectTrigger className="w-36 bg-secondary border-border">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="valid">Valid</SelectItem>
            <SelectItem value="invalid">Invalid</SelectItem>
          </SelectContent>
        </Select>
        <TableCsvActions filename="inventory-management-table.csv" onUpload={handleUploadCsv} />
        <Button
          onClick={() => {
            setEditingItem(null)
            setDialogOpen(true)
          }}
          className="flex items-center gap-2">
          <Plus className="h-4 w-4" />
          New item
        </Button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-secondary hover:bg-secondary">
              {/* Expand toggle column */}
              <TableHead className="w-8" />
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
                Min/Max
              </TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Locations
              </TableHead>
              <TableHead className="w-25 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length + 4} className="text-center text-muted-foreground py-10">
                  No inventory items found
                </TableCell>
              </TableRow>
            ) : (
              filtered.map(item => {
                const isLow = item.totalQuantityInStock <= item.minQuantityInStock
                const isExpanded = expandedIds.has(item.id)
                return (
                  <React.Fragment key={item.id}>
                    <TableRow
                      className={`hover:bg-secondary/50 transition-colors ${isExpanded ? 'bg-secondary/30' : ''}`}>
                      {/* Expand toggle */}
                      <TableCell className="pr-0">
                        <button
                          type="button"
                          onClick={() => toggleExpand(item.id)}
                          className="flex items-center justify-center h-5 w-5 rounded text-muted-foreground hover:text-foreground transition-colors"
                          aria-label={isExpanded ? 'Collapse locations' : 'Expand locations'}>
                          <ChevronRight
                            className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                          />
                        </button>
                      </TableCell>
                      <TableCell className="font-mono text-sm font-medium">{item.beNumber}</TableCell>
                      <TableCell className="text-sm">
                        {item.materialName ?? <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-sm max-w-50 truncate" title={item.shortDescription}>
                        {item.shortDescription}
                      </TableCell>
                      <TableCell className="text-sm">
                        <span className={`font-semibold ${isLow ? 'text-destructive' : ''}`}>
                          {item.totalQuantityInStock}
                        </span>
                        {isLow && <AlertTriangle className="inline ml-1 h-3.5 w-3.5 text-destructive" />}
                      </TableCell>
                      <TableCell>
                        {item.valid ? (
                          <Badge
                            variant="secondary"
                            className="text-xs bg-green-500/15 text-green-700 dark:text-green-400">
                            Valid
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs bg-red-500/15 text-red-700 dark:text-red-400">
                            Invalid
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {item.minQuantityInStock} / {item.maxQuantityInStock}
                      </TableCell>
                      {/* Locations summary */}
                      <TableCell className="text-sm">
                        {item.locations.length === 0 ? (
                          <span className="text-muted-foreground text-xs">No locations</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors">
                            <MapPin className="h-3.5 w-3.5" />
                            <span className="text-xs">
                              {item.locations.length} location{item.locations.length !== 1 ? 's' : ''}
                            </span>
                          </button>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {item.deleted ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title="Restore"
                              onClick={() => handleRestore(item.id)}>
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          ) : (
                            <>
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
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>

                    {/* Expandable locations panel */}
                    {isExpanded && (
                      <TableRow className="bg-secondary/10 hover:bg-secondary/10">
                        <TableCell colSpan={columns.length + 4} className="p-0">
                          <InventoryLocationsPanel
                            item={item}
                            warehousePlaces={warehousePlaces}
                            onLocationsChange={updated => handleLocationsChange(item.materialId, updated)}
                          />
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Showing {filtered.length} of {items.length} item{items.length !== 1 ? 's' : ''}
      </p>

      <InventoryManagementFormDialog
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
