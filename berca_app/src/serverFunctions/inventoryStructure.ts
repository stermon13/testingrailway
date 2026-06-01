'use server'
import {revalidatePath} from 'next/cache'
import {protectedFormAction} from '@/lib/serverFunctions'
import {setInventoryStructureQuantity, deleteInventoryStructure} from '@/dal/inventoryStructure'
import {setInventoryStructureSchema, deleteInventoryStructureSchema} from '@/schemas/inventoryStructureSchemas'

const REVALIDATE = '/departments/warehouse/inventory'

export const setInventoryStructureQuantityAction = protectedFormAction({
  schema: setInventoryStructureSchema,
  functionName: 'Set inventory structure quantity',
  globalErrorMessage: 'Could not update inventory location quantity, please try again.',
  serverFn: async ({data, logger}) => {
    await setInventoryStructureQuantity(data.materialId, data.warehousePlaceId, Number(data.quantity))
    logger.info(
      `InventoryStructure set: material=${data.materialId} place=${data.warehousePlaceId} qty=${data.quantity}`,
    )
    revalidatePath(REVALIDATE)
    return {success: true}
  },
})

export const deleteInventoryStructureAction = protectedFormAction({
  schema: deleteInventoryStructureSchema,
  functionName: 'Delete inventory structure link',
  globalErrorMessage: 'Could not remove the location link, please try again.',
  serverFn: async ({data, logger}) => {
    await deleteInventoryStructure(data.materialId, data.warehousePlaceId)
    logger.info(`InventoryStructure deleted: material=${data.materialId} place=${data.warehousePlaceId}`)
    revalidatePath(REVALIDATE)
    return {success: true}
  },
})

