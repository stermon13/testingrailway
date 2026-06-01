import 'server-only'
import {randomUUID} from 'crypto'
import {prismaClient} from './prismaClient'
import type {InventoryStructure, WarehousePlace, Material, Prisma} from '@/generated/prisma/client'

export type InventoryStructureWithRelations = InventoryStructure & {
  Material: Pick<Material, 'id' | 'beNumber' | 'name' | 'shortDescription' | 'unitId'>
  WarehousePlace: Pick<WarehousePlace, 'id' | 'abbreviation' | 'place' | 'shelf' | 'column' | 'layer'>
}

/**
 * Get all inventory structures (material-to-warehouse-place associations)
 */
export async function getInventoryStructures(): Promise<InventoryStructureWithRelations[]> {
  return prismaClient.inventoryStructure.findMany({
    include: {
      Material: {
        select: {id: true, beNumber: true, name: true, shortDescription: true, unitId: true},
      },
      WarehousePlace: {
        select: {id: true, abbreviation: true, place: true, shelf: true, column: true, layer: true},
      },
    },
    orderBy: [{Material: {beNumber: 'asc'}}, {WarehousePlace: {abbreviation: 'asc'}}],
  })
}

/**
 * Get inventory structures for a specific material
 */
export async function getInventoryStructuresByMaterialId(materialId: string): Promise<InventoryStructureWithRelations[]> {
  return prismaClient.inventoryStructure.findMany({
    where: {materialId},
    include: {
      Material: {
        select: {id: true, beNumber: true, name: true, shortDescription: true, unitId: true},
      },
      WarehousePlace: {
        select: {id: true, abbreviation: true, place: true, shelf: true, column: true, layer: true},
      },
    },
    orderBy: {WarehousePlace: {abbreviation: 'asc'}},
  })
}

/**
 * Get inventory structure for a specific material-warehouse-place combination
 */
export async function getInventoryStructureByMaterialAndPlace(
  materialId: string,
  warehousePlaceId: string,
): Promise<InventoryStructureWithRelations | null> {
  return prismaClient.inventoryStructure.findUnique({
    where: {
      materialId_warehousePlaceId: {materialId, warehousePlaceId},
    },
    include: {
      Material: {
        select: {id: true, beNumber: true, name: true, shortDescription: true, unitId: true},
      },
      WarehousePlace: {
        select: {id: true, abbreviation: true, place: true, shelf: true, column: true, layer: true},
      },
    },
  })
}

/**
 * Ensure a material/place combination exists before attempting to update it.
 */
export async function ensureInventoryStructureExists(
  materialId: string,
  warehousePlaceId: string,
  tx?: Prisma.TransactionClient,
): Promise<InventoryStructure> {
  const db = tx ?? prismaClient

  const existing = await db.inventoryStructure.findUnique({
    where: {materialId_warehousePlaceId: {materialId, warehousePlaceId}},
  })

  if (existing) return existing

  return db.inventoryStructure.create({
    data: {
      id: randomUUID(),
      materialId,
      warehousePlaceId,
      quantity: 0,
    },
  })
}

/**
 * Get total quantity in stock for a material (sum of all warehouse locations)
 */
export async function getMaterialTotalStock(materialId: string): Promise<number> {
  const result = await prismaClient.inventoryStructure.aggregate({
    where: {materialId},
    _sum: {quantity: true},
  })
  return result._sum.quantity ?? 0
}

/**
 * Create or update inventory structure for a material-warehouse-place combination
 */
export async function upsertInventoryStructure(
  data: {
    materialId: string
    warehousePlaceId: string
    quantity: number
  },
  tx?: Prisma.TransactionClient,
): Promise<InventoryStructure> {
  const db = tx ?? prismaClient
  return db.inventoryStructure.upsert({
    where: {
      materialId_warehousePlaceId: {
        materialId: data.materialId,
        warehousePlaceId: data.warehousePlaceId,
      },
    },
    create: {
      id: randomUUID(),
      materialId: data.materialId,
      warehousePlaceId: data.warehousePlaceId,
      quantity: Math.max(0, data.quantity),
    },
    update: {
      quantity: Math.max(0, data.quantity),
    },
  })
}

/**
 * Increment quantity in inventory structure
 */
export async function incrementInventoryStructureQuantity(
  materialId: string,
  warehousePlaceId: string,
  delta: number,
  tx?: Prisma.TransactionClient,
): Promise<InventoryStructure | null> {
  if (delta === 0) return null

  const db = tx ?? prismaClient

  const current = await ensureInventoryStructureExists(materialId, warehousePlaceId, db)
  const nextQuantity = Math.max(current.quantity + delta, 0)

  return db.inventoryStructure.update({
    where: {
      materialId_warehousePlaceId: {materialId, warehousePlaceId},
    },
    data: {
      quantity: nextQuantity,
    },
  })
}

/**
 * Set quantity in inventory structure
 */
export async function setInventoryStructureQuantity(
  materialId: string,
  warehousePlaceId: string,
  quantity: number,
  tx?: Prisma.TransactionClient,
): Promise<InventoryStructure> {
  const db = tx ?? prismaClient
  return db.inventoryStructure.upsert({
    where: {
      materialId_warehousePlaceId: {materialId, warehousePlaceId},
    },
    create: {
      id: randomUUID(),
      materialId,
      warehousePlaceId,
      quantity: Math.max(0, quantity),
    },
    update: {
      quantity: Math.max(0, quantity),
    },
  })
}

/**
 * Delete inventory structure for a specific material-warehouse-place combination
 */
export async function deleteInventoryStructure(
  materialId: string,
  warehousePlaceId: string,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  const db = tx ?? prismaClient
  await db.inventoryStructure.deleteMany({
    where: {
      materialId,
      warehousePlaceId,
    },
  })
}

/**
 * Delete all inventory structures for a material
 */
export async function deleteInventoryStructuresForMaterial(
  materialId: string,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  const db = tx ?? prismaClient
  await db.inventoryStructure.deleteMany({
    where: {materialId},
  })
}

/**
 * Get materials with their total stock and warehouse locations
 */
export async function getMaterialsWithInventory() {
  const materials = await prismaClient.material.findMany({
    where: {deleted: false},
    include: {
      InventoryStructure: {
        include: {
          WarehousePlace: {
            select: {id: true, abbreviation: true, place: true, shelf: true, column: true, layer: true},
          },
        },
        orderBy: {WarehousePlace: {abbreviation: 'asc'}},
      },
      Unit: {select: {id: true, abbreviation: true}},
    },
    orderBy: {beNumber: 'asc'},
  })

  return materials.map(material => {
    const totalStock = material.InventoryStructure.reduce((sum, inv) => sum + inv.quantity, 0)
    return {
      ...material,
      totalStock,
    }
  })
}

/**
 * Auto-generate inventory structure when assigning material to warehouse place
 */
export async function assignMaterialToWarehousePlace(
  materialId: string,
  warehousePlaceId: string,
  initialQuantity: number = 0,
  tx?: Prisma.TransactionClient,
): Promise<InventoryStructure> {
  return upsertInventoryStructure(
    {
      materialId,
      warehousePlaceId,
      quantity: initialQuantity,
    },
    tx,
  )
}

