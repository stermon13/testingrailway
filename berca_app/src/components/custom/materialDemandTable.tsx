'use client'

import {Fragment, useEffect, useMemo, useState} from 'react'
import Link from 'next/link'
import type {Route} from 'next'
import {useRouter} from 'next/navigation'
import {Search, ChevronDown, ChevronUp, Pencil, Check, X, Plus, Trash2, ShoppingCart} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table'
import {Badge} from '@/components/ui/badge'
import {Checkbox} from '@/components/ui/checkbox'
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from '@/components/ui/dialog'
import {Label} from '@/components/ui/label'
import type {MappedMaterialDemand, MaterialDemandMaterialOption} from '@/types/materialDemand'
import {generateIncomingDeliveryNumber} from '@/lib/utils'
import {
  createMaterialDemandAction,
  updateMaterialDemandAction,
  removeMaterialDemandSourceAction,
  assignMaterialDemandSourceAction,
  createManualDemandSourceAction,
} from '@/serverFunctions/materialDemands'
import {createInventoryOrderAction} from '@/serverFunctions/inventoryOrders'
import {selectQuoteSupplierLineAction} from '@/serverFunctions/quoteSupplierLines'
import {createQuoteSupplierAction} from '@/serverFunctions/quoteSuppliers'
import {DEMAND_PERMISSION_LEVELS} from '@/constants'

type SortField = 'material' | 'totalRequiredQty' | 'reservedQty' | 'sourceCount' | 'quoteLineCount' | 'createdAt'
type SortDir = 'asc' | 'desc'
type RankingPolicy = 'best-price' | 'fastest-delivery' | 'balanced'

interface MaterialDemandTableProps {
  initialEntries: MappedMaterialDemand[]
  materials: MaterialDemandMaterialOption[]
  suppliers: {id: string; name: string}[]
  currentUserRole: string
  currentUserLevel: number
  departmentId: string
}

const thClass = 'cursor-pointer select-none whitespace-nowrap text-xs'
const tdClass = 'whitespace-nowrap text-muted-foreground text-sm'

function extractActionError(result: unknown): string | null {
  if (
    !result ||
    typeof result !== 'object' ||
    !('success' in result) ||
    (result as {success?: boolean}).success !== false
  ) {
    return null
  }

  const errors = (result as {errors?: {global?: string[]; message?: string[]}}).errors
  return errors?.message?.[0] ?? errors?.global?.[0] ?? 'Could not save material demand.'
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-GB', {day: '2-digit', month: 'short', year: 'numeric'})
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('nl-BE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function deliveryRank(days: number | null) {
  return days ?? Number.MAX_SAFE_INTEGER
}

function compareQuoteOptions(
  a: {unitPrice: number; deliveryTimeDays: number | null; isEligibleForBest: boolean},
  b: {unitPrice: number; deliveryTimeDays: number | null; isEligibleForBest: boolean},
  policy: RankingPolicy,
) {
  const aBucket = a.isEligibleForBest ? 0 : 1
  const bBucket = b.isEligibleForBest ? 0 : 1
  if (aBucket !== bBucket) return aBucket - bBucket

  if (policy === 'fastest-delivery') {
    const byDelivery = deliveryRank(a.deliveryTimeDays) - deliveryRank(b.deliveryTimeDays)
    if (byDelivery !== 0) return byDelivery
    return a.unitPrice - b.unitPrice
  }

  if (policy === 'balanced') {
    const aScore = a.unitPrice + deliveryRank(a.deliveryTimeDays) * 0.02
    const bScore = b.unitPrice + deliveryRank(b.deliveryTimeDays) * 0.02
    if (aScore !== bScore) return aScore - bScore
    return a.unitPrice - b.unitPrice
  }

  const byPrice = a.unitPrice - b.unitPrice
  if (byPrice !== 0) return byPrice
  return deliveryRank(a.deliveryTimeDays) - deliveryRank(b.deliveryTimeDays)
}

function SortIcon({field, sortField, sortDir}: {field: SortField; sortField: SortField; sortDir: SortDir}) {
  if (sortField !== field) return null
  return sortDir === 'asc' ? (
    <ChevronUp className="inline h-3.5 w-3.5 ml-1" />
  ) : (
    <ChevronDown className="inline h-3.5 w-3.5 ml-1" />
  )
}

function materialLabel(m: MaterialDemandMaterialOption) {
  return [m.beNumber, m.shortDescription ?? m.name].filter(Boolean).join(' — ') || m.id
}

function generateLowStockRequestNumber() {
  return generateIncomingDeliveryNumber('OR')
}

function getQuoteState(entry: MappedMaterialDemand): {label: string; className: string} {
  const activeOptions = entry.quoteOptions.filter(option => !option.deleted)
  if (activeOptions.length === 0) {
    return {
      label: 'No quote',
      className: 'border border-slate-500/40 bg-slate-500/15 text-slate-700 dark:text-slate-200 font-medium',
    }
  }

  if (activeOptions.some(option => option.acceptedForPOB)) {
    return {
      label: 'Approved quote',
      className: 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
    }
  }

  if (activeOptions.some(option => option.received)) {
    return {
      label: 'Received quote',
      className: 'border border-blue-500/30 bg-blue-500/10 text-blue-700',
    }
  }

  if (activeOptions.some(option => option.sent && option.isCurrentlyValid)) {
    return {
      label: 'Sent to supplier',
      className: 'border border-sky-500/30 bg-sky-500/10 text-sky-700',
    }
  }

  if (activeOptions.some(option => option.sent && !option.isCurrentlyValid)) {
    return {
      label: 'Sent (expired)',
      className: 'border border-amber-500/30 bg-amber-500/10 text-amber-700',
    }
  }

  if (activeOptions.some(option => option.rejected)) {
    return {
      label: 'Rejected',
      className: 'border border-red-500/30 bg-red-500/10 text-red-700',
    }
  }

  return {
    label: 'Draft quote',
    className: 'border border-violet-500/30 bg-violet-500/10 text-violet-700',
  }
}

export function MaterialDemandTable({
  initialEntries,
  materials,
  suppliers,
  currentUserRole,
  currentUserLevel,
  departmentId,
}: MaterialDemandTableProps) {
  const router = useRouter()
  const isAdmin = currentUserRole === 'Administrator' || currentUserLevel >= 100
  const canEditRequiredQty = isAdmin || currentUserLevel >= 80
  const canCreate = isAdmin || currentUserLevel >= 80
  const canEdit = currentUserLevel >= 40
  const canDeleteSource = isAdmin || currentUserLevel >= 80
  const canAssign = isAdmin || currentUserLevel >= DEMAND_PERMISSION_LEVELS.assign
  const canAddSource = isAdmin || currentUserLevel >= DEMAND_PERMISSION_LEVELS.addSource

  // ── Original single-row quote dialog ─────────────────────────────────────────
  const [makeQuoteDialog, setMakeQuoteDialog] = useState<{entry: MappedMaterialDemand; supplierId: string} | null>(null)

  // ── Multi-select bulk quote creation ─────────────────────────────────────────
  const [selectedDemandIds, setSelectedDemandIds] = useState<Set<string>>(new Set())
  const [bulkQuoteDialog, setBulkQuoteDialog] = useState(false)
  const [bulkSupplierId, setBulkSupplierId] = useState<string>('__none__')
  const [bulkQuoteLoading, setBulkQuoteLoading] = useState(false)

  const [assignDialog, setAssignDialog] = useState<{
    entry: MappedMaterialDemand
    sourceId: string
    currentReservedQty: number
    requiredQty: number
    sourceLabel: string
  } | null>(null)
  const [assignQty, setAssignQty] = useState('0')
  const [assignLoading, setAssignLoading] = useState(false)

  const [addSourceDialog, setAddSourceDialog] = useState<{
    entry: MappedMaterialDemand
  } | null>(null)
  const [newSourceLabel, setNewSourceLabel] = useState('')
  const [newSourceQty, setNewSourceQty] = useState('1')
  const [addSourceLoading, setAddSourceLoading] = useState(false)

  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>('material')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  const [creating, setCreating] = useState(false)
  const [newMaterialId, setNewMaterialId] = useState<string>('')
  const [newTotalRequiredQty, setNewTotalRequiredQty] = useState<string>('0')
  const [newReservedQty, setNewReservedQty] = useState<string>('0')
  const [actionError, setActionError] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTotalRequiredQty, setEditTotalRequiredQty] = useState<string>('0')
  const [editReservedQty, setEditReservedQty] = useState<string>('0')
  const [expandedDemandIds, setExpandedDemandIds] = useState<Set<string>>(new Set())
  const [expandedSourceDemandIds, setExpandedSourceDemandIds] = useState<Set<string>>(new Set())
  const [lineActionLoadingId, setLineActionLoadingId] = useState<string | null>(null)
  const [sourceActionLoadingId, setSourceActionLoadingId] = useState<string | null>(null)
  const [removeSourceDialog, setRemoveSourceDialog] = useState<{
    entryId: string
    sourceId: string
    sourceLabel: string
    sourceCount: number
  } | null>(null)
  const [rankingPolicy, setRankingPolicy] = useState<RankingPolicy>('balanced')
  const [showEligibleOnly, setShowEligibleOnly] = useState(false)
  const [lowStockRequestDialog, setLowStockRequestDialog] = useState<{entry: MappedMaterialDemand; qty: string} | null>(
    null,
  )

  const usedMaterialIds = useMemo(() => new Set(initialEntries.map(e => e.materialId)), [initialEntries])
  const availableMaterials = useMemo(
    () =>
      materials
        .filter(m => !usedMaterialIds.has(m.id))
        .sort((a, b) => materialLabel(a).localeCompare(materialLabel(b))),
    [materials, usedMaterialIds],
  )

  const eligibleSuppliersForDialog = useMemo(() => {
    if (!makeQuoteDialog) return []
    return suppliers.filter(supplier => makeQuoteDialog.entry.eligibleSupplierCompanyIds.includes(supplier.id))
  }, [makeQuoteDialog, suppliers])

  // Suppliers eligible for the bulk quote: intersection of eligible suppliers across all selected entries
  const bulkEligibleSuppliers = useMemo(() => {
    if (selectedDemandIds.size === 0) return suppliers
    const selectedEntries = initialEntries.filter(e => selectedDemandIds.has(e.id))
    if (selectedEntries.length === 0) return suppliers
    const firstSet = new Set(selectedEntries[0].eligibleSupplierCompanyIds)
    for (const entry of selectedEntries.slice(1)) {
      for (const id of firstSet) {
        if (!entry.eligibleSupplierCompanyIds.includes(id)) firstSet.delete(id)
      }
    }
    return suppliers.filter(s => firstSet.has(s.id))
  }, [selectedDemandIds, initialEntries, suppliers])

  const filtered = initialEntries
    .filter(entry => {
      if (!search) return true
      const q = search.toLowerCase()
      return (
        (entry.materialBeNumber ?? '').toLowerCase().includes(q) || (entry.materialName ?? '').toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      const aIsLowStock = a.isLowStock ? 0 : 1
      const bIsLowStock = b.isLowStock ? 0 : 1
      if (aIsLowStock !== bIsLowStock) return aIsLowStock - bIsLowStock

      const aHasRequired = a.totalRequiredQty > 0 ? 0 : 1
      const bHasRequired = b.totalRequiredQty > 0 ? 0 : 1
      if (aHasRequired !== bHasRequired) return aHasRequired - bHasRequired

      const dir = sortDir === 'asc' ? 1 : -1
      const cmpStr = (x: string | null | undefined, y: string | null | undefined) =>
        dir * (x ?? '').localeCompare(y ?? '')
      switch (sortField) {
        case 'material':
          return cmpStr(a.materialBeNumber ?? a.materialName, b.materialBeNumber ?? b.materialName)
        case 'totalRequiredQty':
          return dir * (a.totalRequiredQty - b.totalRequiredQty)
        case 'reservedQty':
          return dir * (a.reservedQty - b.reservedQty)
        case 'sourceCount':
          return dir * (a.sourceCount - b.sourceCount)
        case 'quoteLineCount':
          return dir * (a.quoteLineCount - b.quoteLineCount)
        case 'createdAt':
          return cmpStr(a.createdAt, b.createdAt)
        default:
          return 0
      }
    })

  useEffect(() => {
    const demandIdsWithSources = new Set(initialEntries.filter(entry => entry.sourceCount > 0).map(entry => entry.id))
    setExpandedSourceDemandIds(prev => {
      const next = new Set([...prev].filter(id => demandIdsWithSources.has(id)))
      const unchanged = next.size === prev.size && [...next].every(id => prev.has(id))
      return unchanged ? prev : next
    })
  }, [initialEntries])

  function toggleSort(field: SortField) {
    if (sortField === field) setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'))
    else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  function startEdit(entry: MappedMaterialDemand) {
    setEditingId(entry.id)
    setEditTotalRequiredQty(String(entry.totalRequiredQty))
    setEditReservedQty(String(entry.reservedQty))
  }

  function cancelEdit() {
    setEditingId(null)
    setEditTotalRequiredQty('0')
    setEditReservedQty('0')
  }

  function toggleQuotes(demandId: string) {
    setExpandedDemandIds(prev => {
      const next = new Set(prev)
      if (next.has(demandId)) next.delete(demandId)
      else next.add(demandId)
      return next
    })
  }

  function toggleSources(demandId: string) {
    setExpandedSourceDemandIds(prev => {
      const next = new Set(prev)
      if (next.has(demandId)) next.delete(demandId)
      else next.add(demandId)
      return next
    })
  }

  // ── Original single-row quote handlers (unchanged) ────────────────────────────

  function openMakeQuoteDialog(entry: MappedMaterialDemand) {
    const hasBlockingQuote = entry.quoteOptions.some(
      option => !option.deleted && !(option.sent && option.acceptedForPOB),
    )
    if (hasBlockingQuote) {
      setActionError(
        'A quote already exists for this demand. Create another quote from the existing quote detail if needed.',
      )
      return
    }

    if (entry.eligibleSupplierCompanyIds.length === 0) {
      setActionError('No suppliers are linked to this material. Add a material supplier first.')
      return
    }

    setMakeQuoteDialog({entry, supplierId: '__none__'})
  }

  function continueToQuotePage() {
    if (!makeQuoteDialog) return
    if (!makeQuoteDialog.supplierId || makeQuoteDialog.supplierId === '__none__') {
      setActionError('Please select a supplier first.')
      return
    }

    const {entry, supplierId} = makeQuoteDialog
    if (!entry.eligibleSupplierCompanyIds.includes(supplierId)) {
      setActionError('Selected supplier is not linked to this material.')
      return
    }

    const initialQuoteQty = Math.max(entry.totalRequiredQty, 1)
    setMakeQuoteDialog(null)
    setActionError(null)
    router.push(
      `/departments/${departmentId}/orderQuote?materialId=${entry.materialId}&materialDemandId=${entry.id}&supplierId=${supplierId}&quoteQty=${initialQuoteQty}` as Route,
    )
  }

  // ── Multi-select helpers ──────────────────────────────────────────────────────

  function getCommonSupplierIds(candidateEntry: MappedMaterialDemand): string[] {
    if (selectedDemandIds.size === 0) return candidateEntry.eligibleSupplierCompanyIds
    const selectedEntries = initialEntries.filter(e => selectedDemandIds.has(e.id))
    const intersection = new Set(candidateEntry.eligibleSupplierCompanyIds)
    for (const entry of selectedEntries) {
      for (const id of intersection) {
        if (!entry.eligibleSupplierCompanyIds.includes(id)) intersection.delete(id)
      }
    }
    return [...intersection]
  }

  function canSelectEntry(entry: MappedMaterialDemand): boolean {
    if (selectedDemandIds.has(entry.id)) return true
    if (entry.eligibleSupplierCompanyIds.length === 0) return false
    // Rows with a blocking quote cannot be added to a bulk quote
    const hasBlockingQuote = entry.quoteOptions.some(
      option => !option.deleted && !(option.sent && option.acceptedForPOB),
    )
    if (hasBlockingQuote) return false
    if (selectedDemandIds.size > 0) {
      return getCommonSupplierIds(entry).length > 0
    }
    return true
  }

  function toggleDemandSelection(entry: MappedMaterialDemand) {
    setSelectedDemandIds(prev => {
      const next = new Set(prev)
      if (next.has(entry.id)) {
        next.delete(entry.id)
      } else {
        if (!canSelectEntry(entry)) return prev
        next.add(entry.id)
      }
      return next
    })
    setActionError(null)
  }

  function clearSelection() {
    setSelectedDemandIds(new Set())
    setBulkSupplierId('__none__')
  }

  function openBulkQuoteDialog() {
    if (selectedDemandIds.size === 0) return
    if (bulkEligibleSuppliers.length === 1) {
      setBulkSupplierId(bulkEligibleSuppliers[0].id)
    } else {
      setBulkSupplierId('__none__')
    }
    setBulkQuoteDialog(true)
  }

  async function handleBulkQuoteCreate() {
    if (!bulkSupplierId || bulkSupplierId === '__none__') {
      setActionError('Please select a supplier.')
      return
    }

    const selectedEntries = initialEntries
      .filter(e => selectedDemandIds.has(e.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

    if (selectedEntries.length === 0) return

    setBulkQuoteLoading(true)
    setActionError(null)

    const basePayload = {
      quoteNumber: '',
      rejected: false,
      acceptedForPOB: false,
      companyId: bulkSupplierId,
    }

    try {
      const [first, ...rest] = selectedEntries

      const createResult = await createQuoteSupplierAction({
        ...basePayload,
        initialMaterialId: first.materialId,
        initialMaterialDemandId: first.id,
        initialQuantity: Math.max(first.totalRequiredQty, 1),
      })

      const createError = extractActionError(createResult)
      if (createError) {
        setActionError(createError)
        return
      }

      for (const entry of rest) {
        const lineResult = await createQuoteSupplierAction({
          ...basePayload,
          initialMaterialId: entry.materialId,
          initialMaterialDemandId: entry.id,
          initialQuantity: Math.max(entry.totalRequiredQty, 1),
        })
        const lineError = extractActionError(lineResult)
        if (lineError) {
          setActionError(lineError)
          return
        }
      }

      setBulkQuoteDialog(false)
      clearSelection()
      router.push(`/departments/${departmentId}/orderQuote` as Route)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not create quote.')
    } finally {
      setBulkQuoteLoading(false)
    }
  }

  // ── Other handlers ────────────────────────────────────────────────────────────

  async function handleQuoteLineSelection(demandId: string, lineId: string, selected: boolean) {
    try {
      setLineActionLoadingId(lineId)
      const result = await selectQuoteSupplierLineAction({
        id: lineId,
        selected,
        materialDemandId: demandId,
      })
      const error = extractActionError(result)
      if (error) {
        setActionError(error)
        return
      }
      setActionError(null)
      router.refresh()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update quote selection.')
    } finally {
      setLineActionLoadingId(null)
    }
  }

  async function handleRemoveSource() {
    if (!removeSourceDialog) return
    try {
      setSourceActionLoadingId(removeSourceDialog.sourceId)
      const result = await removeMaterialDemandSourceAction({
        materialDemandId: removeSourceDialog.entryId,
        sourceId: removeSourceDialog.sourceId,
      })
      const error = extractActionError(result)
      if (error) {
        setActionError(error)
        return
      }

      if (removeSourceDialog.sourceCount <= 1) {
        setExpandedSourceDemandIds(prev => {
          const next = new Set(prev)
          next.delete(removeSourceDialog.entryId)
          return next
        })
      }

      setActionError(null)
      setRemoveSourceDialog(null)
      router.refresh()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not remove source line.')
    } finally {
      setSourceActionLoadingId(null)
    }
  }

  async function handleLowStockRequest(entry: MappedMaterialDemand) {
    if (!entry.hasMinimumStock) {
      setActionError('This material does not have a minimum stock configured.')
      return
    }

    const hasManualDemandWithoutSources = entry.totalRequiredQty > 0 && entry.sourceCount === 0
    if (hasManualDemandWithoutSources) {
      setActionError('Order request is disabled: one has already been approved.')
      return
    }

    if (entry.existingLowStockRequestCount > 0) {
      setActionError('A low-stock order request already exists for this material.')
      return
    }

    setLowStockRequestDialog({
      entry,
      qty: String(entry.suggestedRequestQty),
    })
  }

  async function submitLowStockRequest() {
    if (!lowStockRequestDialog) return
    const {entry, qty} = lowStockRequestDialog
    const requestedQty = Number.parseInt(qty, 10)
    if (Number.isNaN(requestedQty) || requestedQty < 1) {
      setActionError('Please enter a valid quantity (at least 1).')
      return
    }

    try {
      const result = await createInventoryOrderAction({
        materialId: entry.materialId,
        orderNumber: generateLowStockRequestNumber(),
        requestedQty,
        orderDate: new Date().toISOString().slice(0, 10),
        shortDescription: `Low-stock request for ${entry.materialBeNumber ?? entry.materialId}`,
        longDescription: `Stock ${entry.stockQuantity} is at/below minimum ${entry.minimumStockQuantity}.`,
      })

      const error = extractActionError(result)
      if (error) {
        setActionError(error)
        return
      }

      setActionError(null)
      setLowStockRequestDialog(null)
      router.refresh()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not create approval request.')
    }
  }

  async function handleUpdate(id: string) {
    try {
      const totalRequiredQty = Number.parseInt(editTotalRequiredQty, 10)
      const reservedQty = Number.parseInt(editReservedQty, 10)
      const row = initialEntries.find(e => e.id === id)
      const nextTotalRequiredQty = canEditRequiredQty
        ? Number.isNaN(totalRequiredQty)
          ? 0
          : totalRequiredQty
        : (row?.totalRequiredQty ?? 0)

      const result = await updateMaterialDemandAction({
        id,
        totalRequiredQty: nextTotalRequiredQty,
        reservedQty: Number.isNaN(reservedQty) ? 0 : reservedQty,
      })
      const error = extractActionError(result)
      if (error) {
        setActionError(error)
        return
      }
      setActionError(null)
      cancelEdit()
      router.refresh()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not save material demand.')
    }
  }

  async function handleCreate() {
    try {
      if (!newMaterialId) return
      const totalRequiredQty = Number.parseInt(newTotalRequiredQty, 10)
      const reservedQty = Number.parseInt(newReservedQty, 10)

      const result = await createMaterialDemandAction({
        materialId: newMaterialId,
        totalRequiredQty: Number.isNaN(totalRequiredQty) ? 0 : totalRequiredQty,
        reservedQty: Number.isNaN(reservedQty) ? 0 : reservedQty,
      })

      const error = extractActionError(result)
      if (error) {
        setActionError(error)
        return
      }

      setNewMaterialId('')
      setNewTotalRequiredQty('0')
      setNewReservedQty('0')
      setActionError(null)
      setCreating(false)
      router.refresh()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not save material demand.')
    }
  }

  const selectedCount = selectedDemandIds.size
  const selectedEntries = initialEntries.filter(e => selectedDemandIds.has(e.id))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by material number (BE/ISO) or name..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10 bg-secondary border-border placeholder:text-muted-foreground/60"
          />
        </div>
        <div className="flex items-center gap-3">
          <Select value={rankingPolicy} onValueChange={value => setRankingPolicy(value as RankingPolicy)}>
            <SelectTrigger className="w-44 bg-secondary border-border h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="balanced">Best: Balanced</SelectItem>
              <SelectItem value="best-price">Best: Lowest Price</SelectItem>
              <SelectItem value="fastest-delivery">Best: Fastest Delivery</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant={showEligibleOnly ? 'secondary' : 'outline'}
            className="h-9 text-xs"
            onClick={() => setShowEligibleOnly(v => !v)}>
            {showEligibleOnly ? 'Eligible only: ON' : 'Eligible only: OFF'}
          </Button>

          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            {filtered.length} / {initialEntries.length}
          </span>
          {canCreate && (
            <Button
              onClick={() => setCreating(v => !v)}
              className="bg-accent text-accent-foreground hover:bg-accent/80 gap-2">
              <Plus className="h-4 w-4" />
              New Demand
            </Button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {actionError}
        </div>
      )}

      {creating && canCreate && (
        <div className="rounded-xl border border-border/60 bg-card p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2">
              <Select
                value={newMaterialId || '__none__'}
                onValueChange={v => setNewMaterialId(v === '__none__' ? '' : v)}>
                <SelectTrigger className="bg-secondary border-border">
                  <SelectValue placeholder="Select material" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  <SelectItem value="__none__">— Select material —</SelectItem>
                  {availableMaterials.map(material => (
                    <SelectItem key={material.id} value={material.id}>
                      {materialLabel(material)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input
              type="number"
              min={0}
              value={newTotalRequiredQty}
              onChange={e => setNewTotalRequiredQty(e.target.value)}
              className="bg-secondary border-border"
              placeholder="Total required"
            />
            <Input
              type="number"
              min={0}
              value={newReservedQty}
              onChange={e => setNewReservedQty(e.target.value)}
              className="bg-secondary border-border"
              placeholder="Reserved"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setActionError(null)
                setCreating(false)
              }}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={!newMaterialId}>
              Create demand row
            </Button>
          </div>
        </div>
      )}

      {/* ── Bulk quote selection bar ─────────────────────────────────────────── */}
      {selectedCount > 0 && (
        <div className="rounded-xl border border-accent/40 bg-accent/5 px-4 py-3 flex flex-wrap items-center gap-3">
          <ShoppingCart className="h-4 w-4 text-accent shrink-0" />
          <span className="text-sm font-medium text-foreground">
            {selectedCount} material{selectedCount !== 1 ? 's' : ''} selected for bulk quote
          </span>
          <div className="flex flex-wrap gap-1.5">
            {selectedEntries.map(e => (
              <Badge
                key={e.id}
                variant="outline"
                className="text-xs border-accent/40 text-accent cursor-pointer hover:bg-accent/10"
                onClick={() => toggleDemandSelection(e)}>
                {e.materialBeNumber ?? e.materialName ?? e.materialId} ×
              </Badge>
            ))}
          </div>
          {bulkEligibleSuppliers.length === 0 && (
            <span className="text-xs text-destructive">No common supplier for selected materials</span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={clearSelection}>
              Clear
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs bg-accent text-accent-foreground hover:bg-accent/80"
              disabled={bulkEligibleSuppliers.length === 0}
              onClick={openBulkQuoteDialog}>
              Create Bulk Quote →
            </Button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border/60 bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-border/60">
              <TableHead className="w-10">
                <span className="sr-only">Select for bulk quote</span>
              </TableHead>
              <TableHead className={thClass} onClick={() => toggleSort('material')}>
                Material <SortIcon field="material" sortField={sortField} sortDir={sortDir} />
              </TableHead>
              <TableHead className={thClass} onClick={() => toggleSort('totalRequiredQty')}>
                Required Qty <SortIcon field="totalRequiredQty" sortField={sortField} sortDir={sortDir} />
              </TableHead>
              <TableHead className={thClass} onClick={() => toggleSort('reservedQty')}>
                Reserved Qty <SortIcon field="reservedQty" sortField={sortField} sortDir={sortDir} />
              </TableHead>
              <TableHead className={thClass} onClick={() => toggleSort('sourceCount')}>
                Sources <SortIcon field="sourceCount" sortField={sortField} sortDir={sortDir} />
              </TableHead>
              <TableHead className={thClass} onClick={() => toggleSort('quoteLineCount')}>
                Quote Lines <SortIcon field="quoteLineCount" sortField={sortField} sortDir={sortDir} />
              </TableHead>
              <TableHead className={thClass} onClick={() => toggleSort('createdAt')}>
                Created At <SortIcon field="createdAt" sortField={sortField} sortDir={sortDir} />
              </TableHead>
              <TableHead className="w-24">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-28 text-center text-muted-foreground">
                  No material demand rows found.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map(entry => {
                const isEditing = editingId === entry.id
                const materialHref = `/departments/${departmentId}/material/${entry.materialId}` as Route
                const isExpanded = expandedDemandIds.has(entry.id)
                const isSourcesExpanded = expandedSourceDemandIds.has(entry.id)
                const hasManualDemandWithoutSources = entry.totalRequiredQty > 0 && entry.sourceCount === 0
                const hasBlockingQuote = entry.quoteOptions.some(
                  option => !option.deleted && !(option.sent && option.acceptedForPOB),
                )
                const quoteState = getQuoteState(entry)
                const quoteOptions = [...entry.quoteOptions].sort((a, b) => compareQuoteOptions(a, b, rankingPolicy))
                const visibleQuoteOptions = showEligibleOnly
                  ? quoteOptions.filter(option => option.isEligibleForBest)
                  : quoteOptions
                const bestOptionId = quoteOptions.find(option => option.isEligibleForBest)?.id ?? null

                const isSelected = selectedDemandIds.has(entry.id)
                const isSelectable = canSelectEntry(entry)
                const isDimmed = selectedCount > 0 && !isSelected && !isSelectable

                return (
                  <Fragment key={entry.id}>
                    <TableRow
                      className={`border-border/40 hover:bg-secondary/50 transition-opacity ${isDimmed ? 'opacity-40' : ''} ${isSelected ? 'bg-accent/5' : ''}`}>
                      <TableCell className="pr-0">
                        <div className="flex flex-col items-center gap-0.5">
                          <Checkbox
                            checked={isSelected}
                            disabled={!isSelectable && !isSelected}
                            onCheckedChange={() => toggleDemandSelection(entry)}
                            aria-label={`Select ${entry.materialBeNumber ?? entry.materialId} for bulk quote`}
                            className="border-border data-[state=checked]:bg-accent data-[state=checked]:border-accent"
                          />
                          {entry.eligibleSupplierCompanyIds.length === 0 && (
                            <span className="text-[9px] text-muted-foreground leading-none">no supplier</span>
                          )}
                          {entry.eligibleSupplierCompanyIds.length > 0 && hasBlockingQuote && (
                            <span className="text-[9px] text-muted-foreground leading-none">has quote</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className={tdClass}>
                        <Link href={materialHref} className="hover:text-accent hover:underline transition-colors">
                          <div
                            className={`flex flex-col gap-0.5 rounded-md px-2 py-1 ${entry.isLowStock ? 'border border-amber-500/70 bg-amber-500/10' : ''}`}>
                            <div className="flex items-center gap-2">
                              <span className="text-foreground font-medium">{entry.materialBeNumber ?? '—'}</span>
                              {entry.isLowStock && (
                                <Badge className="text-[10px] border border-amber-500/30 bg-amber-500/10 text-amber-700">
                                  Low stock
                                </Badge>
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {entry.materialShortDescription ?? entry.materialName ?? entry.materialId}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              Stock {entry.stockQuantity} / Min{' '}
                              {entry.hasMinimumStock ? entry.minimumStockQuantity : '—'}
                            </span>
                            {entry.inventoryLocations.length > 0 && (
                              <span className="text-[10px] text-muted-foreground">
                                At{' '}
                                {entry.inventoryLocations
                                  .map(location => `${location.warehousePlaceLabel} (${location.quantity})`)
                                  .join(' · ')}
                              </span>
                            )}
                          </div>
                        </Link>
                      </TableCell>
                      <TableCell className={tdClass}>
                        {isEditing && canEditRequiredQty ? (
                          <Input
                            type="number"
                            min={0}
                            value={editTotalRequiredQty}
                            onChange={e => setEditTotalRequiredQty(e.target.value)}
                            className="h-8 bg-secondary border-border"
                          />
                        ) : (
                          <Badge variant="secondary" className="text-xs">
                            {entry.totalRequiredQty}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className={tdClass}>
                        {isEditing ? (
                          <Input
                            type="number"
                            min={0}
                            max={entry.isSerialTracked ? entry.totalRequiredQty : undefined}
                            value={editReservedQty}
                            onChange={e => setEditReservedQty(e.target.value)}
                            className="h-8 bg-secondary border-border"
                          />
                        ) : (
                          (() => {
                            const isOver = entry.reservedQty > entry.totalRequiredQty
                            const isMet =
                              !isOver && entry.reservedQty >= entry.totalRequiredQty && entry.totalRequiredQty > 0
                            return (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Badge
                                  variant="outline"
                                  className={`text-xs ${
                                    isOver
                                      ? 'border-amber-500/60 bg-amber-500/10 text-amber-700'
                                      : isMet
                                        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700'
                                        : 'border-border'
                                  }`}>
                                  {entry.reservedQty}
                                </Badge>
                                {isOver && (
                                  <Badge className="text-[10px] border border-amber-500/40 bg-amber-500/10 text-amber-700">
                                    +{entry.reservedQty - entry.totalRequiredQty} surplus
                                  </Badge>
                                )}
                                {entry.isSerialTracked && (
                                  <span className="text-[10px] text-muted-foreground leading-none">serial</span>
                                )}
                              </div>
                            )
                          })()
                        )}
                      </TableCell>
                      <TableCell className={tdClass}>
                        <div className="flex items-center gap-2">
                          <span>{entry.sourceCount}</span>
                          {(entry.sourceCount > 0 || canAddSource) && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              onClick={() => toggleSources(entry.id)}>
                              {isSourcesExpanded ? 'Hide' : 'Sources'}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className={tdClass}>
                        <div className="flex items-center gap-2">
                          <span>{entry.quoteLineCount}</span>
                          {entry.quoteLineCount > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              onClick={() => toggleQuotes(entry.id)}>
                              {isExpanded ? 'Hide' : 'Compare'}
                            </Button>
                          )}
                          {bestOptionId && (
                            <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                              Best
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className={tdClass}>{formatDate(entry.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {/* Original single-row Make Quote button — unchanged */}
                          <button
                            type="button"
                            disabled={hasBlockingQuote}
                            onClick={() => openMakeQuoteDialog(entry)}
                            className="inline-flex h-7 items-center rounded-md border border-accent/50 bg-accent/10 px-2 text-[11px] font-medium text-accent hover:bg-accent/20 disabled:opacity-50 disabled:cursor-not-allowed">
                            {hasBlockingQuote ? 'Quote exists' : 'Make Quote'}
                          </button>
                          <Badge className={`text-[10px] ${quoteState.className}`}>{quoteState.label}</Badge>
                          {entry.isLowStock && entry.hasMinimumStock && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px] border-amber-500/60 text-amber-700 hover:bg-amber-500/10"
                              disabled={entry.existingLowStockRequestCount > 0 || hasManualDemandWithoutSources}
                              onClick={() => handleLowStockRequest(entry)}>
                              {entry.existingLowStockRequestCount > 0
                                ? 'Request exists'
                                : hasManualDemandWithoutSources
                                  ? 'Demand on row'
                                  : 'Request approval'}
                            </Button>
                          )}
                          {isEditing ? (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-emerald-600 hover:bg-emerald-500/10"
                                onClick={() => handleUpdate(entry.id)}>
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-muted-foreground hover:bg-secondary"
                                onClick={() => {
                                  setActionError(null)
                                  cancelEdit()
                                }}>
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          ) : (
                            canEdit && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-secondary"
                                onClick={() => startEdit(entry)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )
                          )}
                        </div>
                      </TableCell>
                    </TableRow>

                    {isSourcesExpanded && (
                      <TableRow className="bg-secondary/20">
                        <TableCell colSpan={8} className="py-3">
                          <div className="rounded-lg border border-border/50 bg-card overflow-x-auto">
                            <Table>
                              <TableHeader>
                                <TableRow className="border-border/50">
                                  <TableHead className="text-xs">Type</TableHead>
                                  <TableHead className="text-xs">Reference</TableHead>
                                  <TableHead className="text-xs">Required</TableHead>
                                  <TableHead className="text-xs">Reserved</TableHead>
                                  <TableHead className="text-xs">Created</TableHead>
                                  <TableHead className="text-xs w-24">
                                    <span className="sr-only">Actions</span>
                                  </TableHead>
                                  <TableHead className="text-xs w-36">
                                    {canAddSource && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setNewSourceLabel('')
                                          setNewSourceQty('1')
                                          setAddSourceDialog({entry})
                                        }}
                                        className="inline-flex h-6 items-center rounded-md border border-accent bg-accent/10 px-2 text-xs text-accent hover:bg-accent/20 font-medium">
                                        + Add source
                                      </button>
                                    )}
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {entry.sources.length === 0 ? (
                                  <TableRow>
                                    <TableCell colSpan={6} className="text-xs text-muted-foreground py-4">
                                      No source lines found.
                                    </TableCell>
                                  </TableRow>
                                ) : (
                                  entry.sources.map(source => {
                                    const isRemoving = sourceActionLoadingId === source.id
                                    const isOver = source.reservedQty > source.requiredQty
                                    return (
                                      <TableRow key={source.id} className="border-border/30">
                                        <TableCell className="text-xs text-muted-foreground">
                                          {source.isManual ? (
                                            <Badge
                                              variant="outline"
                                              className="text-[10px] border-violet-500/40 text-violet-700">
                                              Manual
                                            </Badge>
                                          ) : (
                                            source.sourceTypeName
                                          )}
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                          {source.manualLabel ?? source.sourceReferenceLabel}
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                          {source.requiredQty}
                                        </TableCell>
                                        <TableCell className="text-xs">
                                          <div className="flex items-center gap-1.5">
                                            <Badge
                                              variant="outline"
                                              className={`text-[10px] ${
                                                source.fulfilled
                                                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700'
                                                  : isOver
                                                    ? 'border-amber-500/60 bg-amber-500/10 text-amber-700'
                                                    : source.reservedQty > 0
                                                      ? 'border-blue-500/40 bg-blue-500/10 text-blue-700'
                                                      : 'border-border'
                                              }`}>
                                              {source.reservedQty}
                                            </Badge>
                                            {isOver && !source.fulfilled && (
                                              <Badge className="text-[10px] border border-amber-500/40 bg-amber-500/10 text-amber-700">
                                                +{source.reservedQty - source.requiredQty} over
                                              </Badge>
                                            )}
                                            {source.fulfilled && (
                                              <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                                                Fulfilled
                                              </Badge>
                                            )}
                                          </div>
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                          {formatDate(source.createdAt)}
                                        </TableCell>
                                        <TableCell>
                                          <div className="flex items-center gap-1">
                                            {canAssign && !source.fulfilled && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-7 px-2 text-xs"
                                                onClick={() => {
                                                  setAssignDialog({
                                                    entry,
                                                    sourceId: source.id,
                                                    currentReservedQty: source.reservedQty,
                                                    requiredQty: source.requiredQty,
                                                    sourceLabel: source.manualLabel ?? source.sourceReferenceLabel,
                                                  })
                                                  setAssignQty(String(source.reservedQty))
                                                }}>
                                                Assign
                                              </Button>
                                            )}
                                            {canDeleteSource && (
                                              <Button
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                                disabled={isRemoving}
                                                onClick={() =>
                                                  setRemoveSourceDialog({
                                                    entryId: entry.id,
                                                    sourceId: source.id,
                                                    sourceLabel: source.manualLabel ?? source.sourceReferenceLabel,
                                                    sourceCount: entry.sourceCount,
                                                  })
                                                }>
                                                <Trash2 className="h-3.5 w-3.5" />
                                              </Button>
                                            )}
                                          </div>
                                        </TableCell>
                                      </TableRow>
                                    )
                                  })
                                )}
                              </TableBody>
                            </Table>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}

                    {isExpanded && (
                      <TableRow className="bg-secondary/20">
                        <TableCell colSpan={8} className="py-3">
                          <div className="rounded-lg border border-border/50 bg-card overflow-x-auto">
                            <Table>
                              <TableHeader>
                                <TableRow className="border-border/50">
                                  <TableHead className="text-xs">Quote</TableHead>
                                  <TableHead className="text-xs">Supplier</TableHead>
                                  <TableHead className="text-xs">Qty</TableHead>
                                  <TableHead className="text-xs">Min Qty</TableHead>
                                  <TableHead className="text-xs">Unit Price</TableHead>
                                  <TableHead className="text-xs">Delivery</TableHead>
                                  <TableHead className="text-xs">Valid Until</TableHead>
                                  <TableHead className="text-xs">Status</TableHead>
                                  <TableHead className="text-xs w-28">
                                    <button
                                      type="button"
                                      disabled={hasBlockingQuote}
                                      onClick={() => openMakeQuoteDialog(entry)}
                                      className="inline-flex h-6 items-center rounded-md border border-accent bg-accent/10 px-2 text-xs text-accent hover:bg-accent/20 font-medium disabled:opacity-50 disabled:cursor-not-allowed">
                                      {hasBlockingQuote ? 'Quote exists' : 'New Quote'}
                                    </button>
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {visibleQuoteOptions.length === 0 && (
                                  <TableRow>
                                    <TableCell colSpan={9} className="text-xs text-muted-foreground py-4">
                                      <div className="flex items-center justify-between gap-3">
                                        <span>No eligible quote options for this material yet.</span>
                                        <div className="flex gap-2">
                                          <button
                                            type="button"
                                            disabled={hasBlockingQuote}
                                            onClick={() => openMakeQuoteDialog(entry)}
                                            className="inline-flex h-7 items-center rounded-md border border-accent bg-accent/10 px-2.5 text-xs text-accent hover:bg-accent/20 font-medium disabled:opacity-50 disabled:cursor-not-allowed">
                                            {hasBlockingQuote ? 'Quote exists' : 'Create Quote'}
                                          </button>
                                          <Link
                                            href={`/departments/${departmentId}/orderQuote` as Route}
                                            className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-xs text-foreground hover:bg-secondary">
                                            All Quotes
                                          </Link>
                                        </div>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                )}

                                {visibleQuoteOptions.map(option => {
                                  const isSelected = entry.selectedQuoteLineIds.includes(option.id)
                                  const isLoading = lineActionLoadingId === option.id
                                  const canSelect = option.isCurrentlyValid && !option.rejected && !option.deleted

                                  return (
                                    <TableRow key={option.id} className="border-border/30">
                                      <TableCell className="text-xs text-muted-foreground">
                                        {option.quoteNumber}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground">
                                        {option.supplierCompanyName}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground">{option.quantity}</TableCell>
                                      <TableCell className="text-xs text-muted-foreground">
                                        {option.minQuantity ?? '—'}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground">
                                        {formatMoney(option.unitPrice)}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground">
                                        {option.deliveryTimeDays !== null ? `${option.deliveryTimeDays} day(s)` : '—'}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground">
                                        {formatDate(option.validUntil)}
                                      </TableCell>
                                      <TableCell>
                                        <div className="flex items-center gap-1.5">
                                          {option.id === bestOptionId && (
                                            <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                                              Best
                                            </Badge>
                                          )}
                                          {option.sent && (
                                            <Badge
                                              variant="outline"
                                              className="text-[10px] border-slate-500/40 text-slate-700">
                                              Sent
                                            </Badge>
                                          )}
                                          {option.received && (
                                            <Badge
                                              variant="outline"
                                              className="text-[10px] border-blue-500/40 text-blue-700">
                                              Received
                                            </Badge>
                                          )}
                                          {!option.isCurrentlyValid && (
                                            <Badge
                                              variant="outline"
                                              className="text-[10px] border-amber-500/40 text-amber-700">
                                              Expired
                                            </Badge>
                                          )}
                                          {option.rejected && (
                                            <Badge className="text-[10px] bg-red-500/15 text-red-700 border border-red-500/30">
                                              Rejected
                                            </Badge>
                                          )}
                                          {option.deleted && (
                                            <Badge variant="outline" className="text-[10px]">
                                              Deleted
                                            </Badge>
                                          )}
                                        </div>
                                      </TableCell>
                                      <TableCell>
                                        <Button
                                          size="sm"
                                          variant={isSelected ? 'secondary' : 'outline'}
                                          className="h-7 text-xs w-full"
                                          disabled={isLoading || (!isSelected && !canSelect)}
                                          onClick={() => handleQuoteLineSelection(entry.id, option.id, !isSelected)}>
                                          {isLoading ? 'Saving…' : isSelected ? 'Selected' : 'Select'}
                                        </Button>
                                      </TableCell>
                                    </TableRow>
                                  )
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Demand rows are unique per material. Auto-create/remove on material lifecycle can be added next.
      </p>

      {/* ── Original single-row Make Quote dialog — unchanged ────────────────── */}
      <Dialog open={!!makeQuoteDialog} onOpenChange={open => !open && setMakeQuoteDialog(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle>Select Supplier</DialogTitle>
            <DialogDescription>
              Choose a supplier for {makeQuoteDialog?.entry.materialBeNumber ?? makeQuoteDialog?.entry.materialId}, then
              continue to quotes.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="makeQuoteSupplier" className="text-xs">
              Supplier
            </Label>
            <Select
              value={makeQuoteDialog?.supplierId ?? '__none__'}
              onValueChange={value => {
                if (!makeQuoteDialog) return
                setMakeQuoteDialog({...makeQuoteDialog, supplierId: value})
              }}>
              <SelectTrigger id="makeQuoteSupplier" className="bg-secondary border-border">
                <SelectValue placeholder="Select supplier" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="__none__">— Select supplier —</SelectItem>
                {eligibleSuppliersForDialog.map(supplier => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMakeQuoteDialog(null)}>
              Cancel
            </Button>
            <Button onClick={continueToQuotePage}>Continue to Quotes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Bulk quote creation dialog ───────────────────────────────────────── */}
      <Dialog open={bulkQuoteDialog} onOpenChange={open => !open && setBulkQuoteDialog(false)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle>Create Bulk Quote</DialogTitle>
            <DialogDescription>
              Select a supplier for the {selectedCount} selected material{selectedCount !== 1 ? 's' : ''}. A quote will
              be created with all selected materials as lines and you'll be taken to the quotes page.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md bg-secondary/50 p-3 text-xs text-muted-foreground space-y-1">
              {selectedEntries.map(e => (
                <div key={e.id} className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{e.materialBeNumber ?? e.materialId}</span>
                  <span className="text-muted-foreground">qty {Math.max(e.totalRequiredQty, 1)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Supplier</Label>
              <Select value={bulkSupplierId} onValueChange={setBulkSupplierId}>
                <SelectTrigger className="bg-secondary border-border">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  <SelectItem value="__none__">— Select supplier —</SelectItem>
                  {bulkEligibleSuppliers.map(s => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {bulkEligibleSuppliers.length === 0 && (
                <p className="text-xs text-destructive">
                  No supplier is linked to all selected materials. Deselect some materials or add supplier links first.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkQuoteDialog(false)} disabled={bulkQuoteLoading}>
              Cancel
            </Button>
            <Button
              disabled={bulkQuoteLoading || !bulkSupplierId || bulkSupplierId === '__none__'}
              onClick={handleBulkQuoteCreate}>
              {bulkQuoteLoading ? 'Creating…' : 'Create & Go to Quotes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Low-stock request dialog */}
      <Dialog open={!!lowStockRequestDialog} onOpenChange={open => !open && setLowStockRequestDialog(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle>Request Stock Replenishment</DialogTitle>
            <DialogDescription>
              How much would you like to request for{' '}
              {lowStockRequestDialog?.entry.materialBeNumber ?? lowStockRequestDialog?.entry.materialId}?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md bg-secondary/50 p-3 text-xs text-muted-foreground space-y-1">
              <p>
                <strong>Current stock:</strong> {lowStockRequestDialog?.entry.stockQuantity}
              </p>
              {lowStockRequestDialog?.entry.inventoryLocations.length ? (
                <p>
                  <strong>Locations:</strong>{' '}
                  {lowStockRequestDialog.entry.inventoryLocations
                    .map(location => `${location.warehousePlaceLabel} (${location.quantity})`)
                    .join(' · ')}
                </p>
              ) : null}
              <p>
                <strong>Minimum required:</strong>{' '}
                {lowStockRequestDialog?.entry.hasMinimumStock ? lowStockRequestDialog?.entry.minimumStockQuantity : '—'}
              </p>
              <p>
                <strong>Suggested:</strong> {lowStockRequestDialog?.entry.suggestedRequestQty}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="requestQty" className="text-xs">
                Quantity to request
              </Label>
              <Input
                id="requestQty"
                type="number"
                min={1}
                value={lowStockRequestDialog?.qty ?? ''}
                onChange={e => {
                  if (lowStockRequestDialog) {
                    setLowStockRequestDialog({...lowStockRequestDialog, qty: e.target.value})
                  }
                }}
                className="bg-secondary border-border"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLowStockRequestDialog(null)}>
              Cancel
            </Button>
            <Button onClick={submitLowStockRequest} className="bg-amber-600 hover:bg-amber-700 text-white">
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removeSourceDialog} onOpenChange={open => !open && setRemoveSourceDialog(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle>Remove source line</DialogTitle>
            <DialogDescription>
              Remove source <strong>{removeSourceDialog?.sourceLabel ?? '—'}</strong>? This will decrease required
              quantity.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveSourceDialog(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={sourceActionLoadingId !== null} onClick={handleRemoveSource}>
              {sourceActionLoadingId ? 'Removing…' : 'Remove source'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign dialog */}
      <Dialog open={!!assignDialog} onOpenChange={open => !open && setAssignDialog(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle>Assign to source</DialogTitle>
            <DialogDescription>
              Set reserved quantity for <strong>{assignDialog?.sourceLabel}</strong>. Required:{' '}
              {assignDialog?.requiredQty} · Current: {assignDialog?.currentReservedQty}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md bg-secondary/50 p-3 text-xs text-muted-foreground space-y-1">
              <p>
                Setting a reserved quantity will immediately deduct that amount from inventory stock. Reducing it will
                add the difference back.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reserved quantity</Label>
              <Input
                type="number"
                min={0}
                max={assignDialog?.entry.isSerialTracked ? assignDialog.requiredQty : undefined}
                value={assignQty}
                onChange={e => setAssignQty(e.target.value)}
                className="bg-secondary border-border"
              />
              {assignDialog?.entry.isSerialTracked && (
                <p className="text-[11px] text-muted-foreground">
                  Serial-tracked — cannot exceed required qty ({assignDialog.requiredQty}).
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignDialog(null)} disabled={assignLoading}>
              Cancel
            </Button>
            <Button
              disabled={assignLoading}
              onClick={async () => {
                if (!assignDialog) return
                setAssignLoading(true)
                try {
                  const result = await assignMaterialDemandSourceAction({
                    materialDemandId: assignDialog.entry.id,
                    sourceId: assignDialog.sourceId,
                    reservedQty: Number.parseInt(assignQty, 10) || 0,
                  })
                  const error = extractActionError(result)
                  if (error) {
                    setActionError(error)
                    return
                  }
                  setActionError(null)
                  setAssignDialog(null)
                  router.refresh()
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Could not assign source.')
                } finally {
                  setAssignLoading(false)
                }
              }}>
              {assignLoading ? 'Saving…' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add manual source dialog */}
      <Dialog open={!!addSourceDialog} onOpenChange={open => !open && setAddSourceDialog(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle>Add manual source</DialogTitle>
            <DialogDescription>
              Add a free-form source to{' '}
              <strong>{addSourceDialog?.entry.materialBeNumber ?? addSourceDialog?.entry.materialId}</strong>. This will
              increase the total required quantity.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Label</Label>
              <Input
                value={newSourceLabel}
                onChange={e => setNewSourceLabel(e.target.value)}
                placeholder="e.g. Reserved for project X"
                className="bg-secondary border-border"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Required quantity</Label>
              <Input
                type="number"
                min={1}
                value={newSourceQty}
                onChange={e => setNewSourceQty(e.target.value)}
                className="bg-secondary border-border"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddSourceDialog(null)} disabled={addSourceLoading}>
              Cancel
            </Button>
            <Button
              disabled={addSourceLoading || !newSourceLabel.trim()}
              onClick={async () => {
                if (!addSourceDialog) return
                setAddSourceLoading(true)
                try {
                  const result = await createManualDemandSourceAction({
                    materialDemandId: addSourceDialog.entry.id,
                    label: newSourceLabel.trim(),
                    requiredQty: Number.parseInt(newSourceQty, 10) || 1,
                  })
                  const error = extractActionError(result)
                  if (error) {
                    setActionError(error)
                    return
                  }
                  setActionError(null)
                  setNewSourceLabel('')
                  setNewSourceQty('1')
                  setAddSourceDialog(null)
                  router.refresh()
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Could not create source.')
                } finally {
                  setAddSourceLoading(false)
                }
              }}>
              {addSourceLoading ? 'Creating…' : 'Add source'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
