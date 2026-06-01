'use server'
import {revalidatePath} from 'next/cache'
import {randomUUID} from 'crypto'
import {createMaterialPlace, updateMaterialPlace, softDeleteMaterialPlace, restoreMaterialPlace} from '@/dal/materialPlace'
import {protectedServerFunction} from '@/lib/serverFunctions'
import {createMaterialPlaceSchema, updateMaterialPlaceSchema, deleteMaterialPlaceSchema} from '@/schemas/materialPlaceSchemas'

const REVALIDATE = '/departments/[departmentId]/materialPlace'

export const createMaterialPlaceAction = protectedServerFunction({
  schema: createMaterialPlaceSchema,
  functionName: 'Create material place',
  serverFn: async ({data, profile, logger}) => {
    const item = await createMaterialPlace({
      ...data,
      id: data.id || randomUUID(),
      // quantityInStock is computed from InventoryStructure; don't persist it here.
      createdAt: new Date(),
      createdBy: profile.id,
    })
    logger.info(`MaterialPlace created: ${item.id}`)
    revalidatePath(REVALIDATE, 'page')
  },
})

export const updateMaterialPlaceAction = protectedServerFunction({
  schema: updateMaterialPlaceSchema,
  functionName: 'Update material place',
  serverFn: async ({data, logger}) => {
    const {id, ...rest} = data
    const item = await updateMaterialPlace(id, {
      ...rest,
      // ignore quantityInStock -- computed from InventoryStructure
    })
    logger.info(`MaterialPlace updated: ${item.id}`)
    revalidatePath(REVALIDATE, 'page')
  },
})

export const deleteMaterialPlaceAction = protectedServerFunction({
  schema: deleteMaterialPlaceSchema,
  functionName: 'Delete material place',
  serverFn: async ({data, profile, logger}) => {
    await softDeleteMaterialPlace(data.id, profile.id)
    logger.info(`MaterialPlace soft-deleted: ${data.id}`)
    revalidatePath(REVALIDATE, 'page')
  },
})

export const restoreMaterialPlaceAction = protectedServerFunction({
  schema: deleteMaterialPlaceSchema,
  functionName: 'Restore material place',
  serverFn: async ({data, logger}) => {
    await restoreMaterialPlace(data.id)
    logger.info(`MaterialPlace restored: ${data.id}`)
    revalidatePath(REVALIDATE, 'page')
  },
})

