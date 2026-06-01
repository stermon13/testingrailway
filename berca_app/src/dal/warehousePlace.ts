import 'server-only'
import {prismaClient} from './prismaClient'
import type {WarehousePlace, Employee, Material, Prisma} from '@/generated/prisma/client'

type WarehousePlaceInventoryLine = {
  quantity: number
  Material: Pick<Material, 'id' | 'beNumber' | 'name' | 'shortDescription'>
}

type WarehousePlaceBase = WarehousePlace & {
  Employee: Pick<Employee, 'id' | 'firstName' | 'lastName'>
  InventoryStructure: WarehousePlaceInventoryLine[]
}

export type WarehousePlaceWithRelations = WarehousePlaceBase & {
  quantityInStock: number
}

async function getWarehousePlaceQuantityMap(warehousePlaceIds: string[]) {
  if (warehousePlaceIds.length === 0) return {}

  const sums = await prismaClient.inventoryStructure.groupBy({
    by: ['warehousePlaceId'],
    where: {warehousePlaceId: {in: warehousePlaceIds}},
    _sum: {quantity: true},
  })

  const map: Record<string, number> = {}
  for (const row of sums) {
    map[row.warehousePlaceId] = row._sum.quantity ?? 0
  }

  return map
}

export async function getWarehousePlaces(): Promise<WarehousePlaceWithRelations[]> {
  const places = await prismaClient.warehousePlace.findMany({
    where: {deleted: false},
    include: {
      Employee: {select: {id: true, firstName: true, lastName: true}},
      InventoryStructure: {
        select: {
          quantity: true,
          Material: {select: {id: true, beNumber: true, name: true, shortDescription: true}},
        },
        orderBy: [{Material: {beNumber: 'asc'}}, {Material: {shortDescription: 'asc'}}],
      },
    },
    orderBy: {place: 'asc'},
  })

  const quantityMap = await getWarehousePlaceQuantityMap(places.map(place => place.id))

  return places.map(place => ({...place, quantityInStock: quantityMap[place.id] ?? 0}))
}


export async function createWarehousePlace(
  data: {
    id: string
    abbreviation: string
    beNumber?: string | null
    serialTrackedId?: string
    multipleMaterial?: boolean
    place?: string
    shelf?: string
    column?: string
    layer?: string
    layerPlace?: string
    information?: string
    createdAt: Date
    createdBy: string
  },
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prismaClient

  return db.warehousePlace.create({
    data: {
      id: data.id,
      abbreviation: data.abbreviation,
        multipleMaterial: data.multipleMaterial ?? false,
      place: data.place,
      shelf: data.shelf,
      column: data.column,
      layer: data.layer,
      layerPlace: data.layerPlace,
      information: data.information,
      createdAt: data.createdAt,
      createdBy: data.createdBy,
    },
  })
}

export async function updateWarehousePlace(
  id: string,
  data: {
    abbreviation?: string
    beNumber?: string | null
    serialTrackedId?: string
    multipleMaterial?: boolean
    place?: string
    shelf?: string
    column?: string
    layer?: string
    layerPlace?: string
    information?: string
  },
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prismaClient

  return db.warehousePlace.update({where: {id}, data})
}

export async function softDeleteWarehousePlace(id: string, deletedBy: string, tx?: Prisma.TransactionClient) {
  const db = tx ?? prismaClient

  return db.warehousePlace.update({
    where: {id},
    data: {deleted: true, deletedAt: new Date(), deletedBy},
  })
}
