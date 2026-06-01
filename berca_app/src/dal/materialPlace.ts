import 'server-only'
import {prismaClient} from './prismaClient'
import type {WarehousePlace, Employee, MaterialSerialTrack} from '@/generated/prisma/client'

// Material Place is currently backed by the warehousePlace table until a dedicated model is introduced.
export type MaterialPlaceWithRelations = WarehousePlace & {
  Employee: Pick<Employee, 'id' | 'firstName' | 'lastName'>
  Employee_WarehousePlace_deletedByToEmployee: Pick<Employee, 'id' | 'firstName' | 'lastName'> | null
  quantityInStock: number
}

export async function getMaterialPlaces(options?: {
  includeDeleted?: boolean
}): Promise<Array<MaterialPlaceWithRelations & {quantityInStock: number}>> {
  const includeDeleted = options?.includeDeleted ?? false
  // Compute total quantity per warehouse place from InventoryStructure
  const sums = await prismaClient.inventoryStructure.groupBy({
    by: ['warehousePlaceId'],
    _sum: {quantity: true},
  })

  const sumMap: Record<string, number> = {}
  for (const s of sums) {
    if (!s.warehousePlaceId) continue
    sumMap[s.warehousePlaceId] = s._sum.quantity ?? 0
  }

  const places = await prismaClient.warehousePlace.findMany({
    where: includeDeleted ? undefined : {deleted: false},
    include: {
      Employee: {select: {id: true, firstName: true, lastName: true}},
      Employee_WarehousePlace_deletedByToEmployee: {select: {id: true, firstName: true, lastName: true}},
    },
    orderBy: {place: 'asc'},
  })

  // Attach computed quantityInStock to each place (not persisted on WarehousePlace model)
  return places.map(p => ({...p, quantityInStock: sumMap[p.id] ?? 0}))
}

export async function getMaterialPlaceById(
  id: string,
): Promise<(MaterialPlaceWithRelations & {quantityInStock: number}) | null> {
  const place = await prismaClient.warehousePlace.findUnique({
    where: {id},
    include: {
      Employee: {select: {id: true, firstName: true, lastName: true}},
      Employee_WarehousePlace_deletedByToEmployee: {select: {id: true, firstName: true, lastName: true}},
    },
  })

  if (!place) return null

  const agg = await prismaClient.inventoryStructure.aggregate({
    where: {warehousePlaceId: id},
    _sum: {quantity: true},
  })

  ;(place as MaterialPlaceWithRelations & {quantityInStock: number}).quantityInStock = agg._sum.quantity ?? 0
  return place as MaterialPlaceWithRelations & {quantityInStock: number}
}

export async function createMaterialPlace(data: {
  id: string
  abbreviation: string
  beNumber?: string
  serialTrackedId?: string
  place?: string
  shelf?: string
  column?: string
  layer?: string
  layerPlace?: string
  information?: string
  createdAt: Date
  createdBy: string
}) {
  // `quantityInStock` is a computed value derived from InventoryStructure.
  // Do not persist it on the WarehousePlace create call; strip it before sending to Prisma.
  const {quantityInStock, ...prismaData} = data as any
  return prismaClient.warehousePlace.create({data: prismaData})
}

export async function updateMaterialPlace(
  id: string,
  data: {
    abbreviation?: string
    beNumber?: string
    serialTrackedId?: string
    place?: string
    shelf?: string
    column?: string
    layer?: string
    layerPlace?: string
    information?: string
  },
) {
  // `quantityInStock` is computed from InventoryStructure; ignore it for updates to WarehousePlace.
  const {quantityInStock, ...prismaData} = data as any
  return prismaClient.warehousePlace.update({where: {id}, data: prismaData})
}

export async function softDeleteMaterialPlace(id: string, deletedBy: string) {
  return prismaClient.warehousePlace.update({
    where: {id},
    data: {deleted: true, deletedAt: new Date(), deletedBy},
  })
}

export async function restoreMaterialPlace(id: string) {
  return prismaClient.warehousePlace.update({
    where: {id},
    data: {deleted: false, deletedAt: null, deletedBy: null},
  })
}
