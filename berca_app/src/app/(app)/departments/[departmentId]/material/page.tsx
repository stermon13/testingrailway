import {getMaterials, getMaterialGroups, getUnits} from '@/dal/materials'
import {MaterialTable} from '@/components/custom/materialTable'
import {getDepartmentById} from '@/dal/department'
import {getSupplierCompanies} from '@/dal/companies'
import {getWarehousePlaces} from '@/dal/warehousePlace'
import type {MappedMaterial} from '@/types/material'
import type {WarehousePlaceOption} from '@/types/warehousePlace'

interface PageProps {
  params: Promise<{departmentId: string}>
}

function getParentBeNumbers(material: unknown): string[] {
  if (!material || typeof material !== 'object') return []

  const links = (material as {MaterialStructure_MaterialStructure_materialIdToMaterial?: unknown})
    .MaterialStructure_MaterialStructure_materialIdToMaterial
  if (!Array.isArray(links)) return []

  return links
    .map(link => {
      if (!link || typeof link !== 'object') return null
      const beNumber = (link as {beNumber?: unknown}).beNumber
      return typeof beNumber === 'string' ? beNumber : null
    })
    .filter((value): value is string => value !== null)
}

type MaterialRow = Awaited<ReturnType<typeof getMaterials>>[number]
type MaterialRowView = MappedMaterial & {warehousePlace: string | null}
type MaterialDocumentFlags = {
  hasAtex: boolean
  hasCE: boolean
  hasROHS: boolean
  hasDS: boolean
  hasDoc: boolean
  has3DCAD: boolean
  has2DCAD: boolean
  hasBDOC: boolean
  hasINSP: boolean
}

export default async function MaterialPage({params}: PageProps) {
  const {departmentId} = await params

  const [department, materials, groups, units, supplierCompanies, warehousePlaces] = await Promise.all([
    getDepartmentById(departmentId),
    getMaterials({includeDeleted: true}),
    getMaterialGroups(),
    getUnits(),
    getSupplierCompanies(),
    getWarehousePlaces(),
  ])

  if (!department) return <p>Department not found</p>

  const groupById = new Map(groups.map(g => [g.id, g]))

  const mappedMaterials: MaterialRowView[] = materials.map((m: MaterialRow) => {
    const materialWithDocuments = m as MaterialRow & MaterialDocumentFlags
    const createdByName = [m.Employee?.firstName, m.Employee?.lastName].filter(Boolean).join(' ').trim()

    const selectedSupplier = m.MaterialSupplier.find(s => s.isPreferred) ?? m.MaterialSupplier[0] ?? null
    const supplierCompanyIds = m.MaterialSupplier.map(s => s.companyId)
    const supplierCompanyNames = m.MaterialSupplier.map(s => s.Company.name)

    const mapped = {
      id: m.id,
      beNumber: m.beNumber ?? '',
      name: m.name ?? null,
      brandOrderNr: m.brandOrderNr,
      shortDescription: m.shortDescription,
      longDescription: m.longDescription ?? null,
      supplierCompanyId: selectedSupplier?.companyId ?? m.preferredSupplierCompanyId ?? null,
      supplierCompanyName: selectedSupplier?.Company.name ?? m.PreferredSupplierCompany?.name ?? null,
      supplierCompanyIds,
      supplierCompanyNames,
      parentBeNumbers: getParentBeNumbers(m),
      brandName: m.brandName ?? null,
      inventoryPlace: null,
      partApproved: (m as any).partApproved ?? false,
      longLeadTime: m.longLeadTime ?? false,
      leadTimeValue: m.MaterialLeadTime?.leadTimeValue ?? null,
      leadTimeUnit: (m.MaterialLeadTime?.leadTimeUnit as 'days' | 'weeks' | 'months' | null) ?? null,
      rejected: m.rejected ?? false,
      hasAtex: materialWithDocuments.hasAtex ?? false,
      hasCe: materialWithDocuments.hasCE ?? false,
      hasRohs: materialWithDocuments.hasROHS ?? false,
      hasDs: materialWithDocuments.hasDS ?? false,
      hasDoc: materialWithDocuments.hasDoc ?? false,
      has3dCad: materialWithDocuments.has3DCAD ?? false,
      has2dCad: materialWithDocuments.has2DCAD ?? false,
      hasBdoc: materialWithDocuments.hasBDOC ?? false,
      hasInsp: materialWithDocuments.hasINSP ?? false,
      materialGroupIdA: m.materialGroupIdA ?? null,
      materialGroupIdB: m.materialGroupIdB ?? null,
      materialGroupIdC: m.materialGroupIdC ?? null,
      materialGroupIdD: m.materialGroupIdD ?? null,
      materialGroupLabelA: m.materialGroupIdA ? (groupById.get(m.materialGroupIdA)?.groupA ?? m.materialGroupIdA) : '',
      materialGroupLabelB: m.materialGroupIdB ? (groupById.get(m.materialGroupIdB)?.groupB ?? m.materialGroupIdB) : '',
      materialGroupLabelC: m.materialGroupIdC ? (groupById.get(m.materialGroupIdC)?.groupC ?? m.materialGroupIdC) : '',
      materialGroupLabelD: m.materialGroupIdD ? (groupById.get(m.materialGroupIdD)?.groupD ?? m.materialGroupIdD) : '',
      materialGroupLabel: [m.materialGroupIdA, m.materialGroupIdB, m.materialGroupIdC, m.materialGroupIdD]
        .filter(Boolean)
        .map(id => {
          const group = groupById.get(id as string)
          if (!group) return id as string
          return [group.groupA, group.groupB, group.groupC, group.groupD].filter(Boolean).join(' / ')
        })
        .join(' | '),
      unitId: m.unitId,
      unitName: m.Unit.unitName,
      unitAbbreviation: m.Unit.abbreviation,
      createdBy: m.createdBy,
      createdByName,
      createdAt: m.Target?.createdAt?.toISOString() ?? null,
      deleted: m.deleted,
      deletedAt: m.deletedAt?.toISOString() ?? null,
      deletedBy: m.deletedBy ?? null,
      isSerialTracked: m.isSerialTracked ?? false,
      serialTrackedId: m.MaterialSerialTrack[0]?.id ?? null,
      isParentPart: false,
    }
    return mapped as MaterialRowView
  })

  const mappedGroups = groups.map(g => ({
    id: g.id,
    groupA: g.groupA,
    groupB: g.groupB ?? null,
    groupC: g.groupC ?? null,
    groupD: g.groupD ?? null,
  }))

  const mappedUnits = units.map(u => ({
    id: u.id,
    unitName: u.unitName,
    abbreviation: u.abbreviation,
  }))

  const mappedSupplierCompanies = supplierCompanies.map(c => ({
    id: c.id,
    name: c.name,
    number: c.number,
  }))

  const mappedWarehousePlaces: WarehousePlaceOption[] = warehousePlaces.map(place => ({
    id: place.id,
    label: [place.abbreviation, place.place, place.shelf, place.column, place.layer, place.layerPlace]
      .filter(Boolean)
      .join(' - '),
    abbreviation: place.abbreviation ?? null,
    place: place.place ?? null,
    shelf: place.shelf ?? null,
    column: place.column ?? null,
    layer: place.layer ?? null,
    layerPlace: place.layerPlace ?? null,
  }))

  const mappedParentPartOptions = materials
    .filter(m => typeof m.beNumber === 'string' && m.beNumber.length > 0)
    .map(m => ({
      beNumber: m.beNumber ?? '',
      shortDescription: m.shortDescription,
    }))

  return (
    <div className="p-6 w-full max-w-none mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Materials</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Manage engineering materials, components, and their specifications.
        </p>
      </div>
      <MaterialTable
        initialMaterials={mappedMaterials}
        materialGroups={mappedGroups}
        units={mappedUnits}
        supplierCompanies={mappedSupplierCompanies}
        warehousePlaces={mappedWarehousePlaces}
        departmentId={departmentId}
        parentPartOptions={mappedParentPartOptions}
      />
    </div>
  )
}
