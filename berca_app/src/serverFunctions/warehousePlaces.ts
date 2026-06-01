'use server'
import {revalidatePath} from 'next/cache'
import {randomUUID} from 'crypto'
import {createWarehousePlace, updateWarehousePlace, softDeleteWarehousePlace} from '@/dal/warehousePlace'
import {upsertInventoryStructure} from '@/dal/inventoryStructure'
import {protectedServerFunction} from '@/lib/serverFunctions'
import {
  createWarehousePlaceSchema,
  updateWarehousePlaceSchema,
  deleteWarehousePlaceSchema,
} from '@/schemas/warehousePlaceSchemas'

const REVALIDATE = '/departments/[departmentId]/place'
const REVALIDATE_MATERIAL = '/departments/engineering/material'
const REVALIDATE_INVENTORY = '/departments/warehouse/inventory'

export const createWarehousePlaceAction = protectedServerFunction({
  schema: createWarehousePlaceSchema,
  functionName: 'Create warehouse place',
  serverFn: async ({data, profile, logger}) => {
    const {materials, ...createData} = data as any
    const item = await createWarehousePlace({
      ...createData,
      id: createData.id || randomUUID(),
      createdAt: new Date(),
      createdBy: profile.id,
    })

    // If material assignments were provided, create/update inventory structure entries
    if (materials && Array.isArray(materials)) {
      for (const m of materials) {
        await upsertInventoryStructure({materialId: m.materialId, warehousePlaceId: item.id, quantity: m.quantity})
      }
    }

    logger.info(`WarehousePlace created: ${item.id}`)
    revalidatePath(REVALIDATE, 'page')
    revalidatePath(REVALIDATE_MATERIAL)
    revalidatePath(REVALIDATE_INVENTORY)
  },
})

export const updateWarehousePlaceAction = protectedServerFunction({
  schema: updateWarehousePlaceSchema,
  functionName: 'Update warehouse place',
  serverFn: async ({data, logger}) => {
    const {id, materials, ...rest} = data as any
    const item = await updateWarehousePlace(id, {...rest})
    // If material assignments were provided, update inventory structure entries
    if (materials && Array.isArray(materials)) {
      const mats = materials as {materialId: string; quantity: number}[]
      for (const m of mats) {
        await upsertInventoryStructure({materialId: m.materialId, warehousePlaceId: id, quantity: m.quantity})
      }
    }

    logger.info(`WarehousePlace updated: ${item.id}`)
    revalidatePath(REVALIDATE, 'page')
    revalidatePath(REVALIDATE_MATERIAL)
    revalidatePath(REVALIDATE_INVENTORY)
  },
})

export const deleteWarehousePlaceAction = protectedServerFunction({
  schema: deleteWarehousePlaceSchema,
  functionName: 'Delete warehouse place',
  serverFn: async ({data, profile, logger}) => {
    await softDeleteWarehousePlace(data.id, profile.id)
    logger.info(`WarehousePlace soft-deleted: ${data.id}`)
    revalidatePath(REVALIDATE, 'page')
    revalidatePath(REVALIDATE_MATERIAL)
    revalidatePath(REVALIDATE_INVENTORY)
  },
})
