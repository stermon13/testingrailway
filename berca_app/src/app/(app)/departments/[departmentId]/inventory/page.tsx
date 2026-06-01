import {getInventory} from '@/dal/inventory'
import {getMaterials} from '@/dal/materials'
import {getWarehousePlaces} from '@/dal/warehousePlace'
import {prismaClient} from '@/dal/prismaClient'
import {InventoryManagementTable} from '@/components/custom/inventoryManagementTable'
import type {MappedInventoryStructure} from '@/types/inventory'

function formatWarehousePlaceLabel(place: {
  abbreviation: string
  place: string | null
  shelf: string | null
  column: string | null
  layer: string | null
  layerPlace: string | null
}) {
  const parts = [place.place, place.shelf, place.column, place.layer, place.layerPlace].filter(Boolean)
  return parts.length > 0 ? parts.join(' - ') : place.abbreviation
}

export default async function InventoryPage() {
  const [inventory, materials, warehousePlaces, inventoryStructures] = await Promise.all([
    getInventory({includeDeleted: true}),
    getMaterials(),
    getWarehousePlaces(),
    prismaClient.inventoryStructure.findMany({
      include: {
        WarehousePlace: true,
      },
    }),
  ])

  // Build a lookup: materialId → MappedInventoryStructure[]
  const locationsByMaterialId = new Map<string, MappedInventoryStructure[]>()
  for (const structure of inventoryStructures) {
    const entry: MappedInventoryStructure = {
      materialId: structure.materialId,
      warehousePlaceId: structure.warehousePlaceId,
      quantity: structure.quantity,
      label: formatWarehousePlaceLabel(structure.WarehousePlace),
      abbreviation: structure.WarehousePlace.abbreviation,
    }
    const existing = locationsByMaterialId.get(structure.materialId) ?? []
    existing.push(entry)
    locationsByMaterialId.set(structure.materialId, existing)
  }

  const mappedItems = inventory.map(i => {
    const locations = locationsByMaterialId.get(i.materialId) ?? []
    return {
      id: i.id,
      materialId: i.materialId,
      beNumber: i.beNumber,
      shortDescription: i.shortDescription,
      longDescription: i.longDescription,
      minQuantityInStock: i.minQuantityInStock,
      maxQuantityInStock: i.maxQuantityInStock,
      information: i.information,
      valid: i.valid,
      noValidDate: i.noValidDate.toISOString(),
      createdAt: i.createdAt.toISOString(),
      createdBy: i.createdBy,
      createdByName: `${i.Employee.firstName} ${i.Employee.lastName}`,
      materialName: i.Material_Inventory_materialIdToMaterial.name ?? null,
      materialDescription: i.Material_Inventory_materialIdToMaterial.shortDescription,
      deleted: i.deleted,
      deletedAt: i.deletedAt?.toISOString() ?? null,
      deletedBy: i.deletedBy ?? null,
      locations,
      totalQuantityInStock: locations.reduce((sum, l) => sum + l.quantity, 0),
    }
  })

  const mappedMaterials = materials
    .filter(m => !mappedItems.some(item => item.materialId === m.id))
    .map(m => ({
      id: m.id,
      beNumber: m.beNumber ?? '',
      name: m.name ?? '',
      shortDescription: m.shortDescription ?? '',
    }))

  const mappedWarehousePlaces = warehousePlaces
    .filter(p => !p.deleted)
    .map(p => ({
      id: p.id,
      label: formatWarehousePlaceLabel(p),
      abbreviation: p.abbreviation,
    }))

  return (
    <div className="p-6 w-full max-w-none">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Inventory Management</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Monitor and control warehouse stock levels, locations, and validity.
        </p>
      </div>
      <InventoryManagementTable
        initialItems={mappedItems}
        materials={mappedMaterials}
        warehousePlaces={mappedWarehousePlaces}
      />
    </div>
  )
}
