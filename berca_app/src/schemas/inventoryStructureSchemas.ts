import {z} from 'zod/v4'

export const setInventoryStructureSchema = z.object({
  materialId: z.string().uuid(),
  warehousePlaceId: z.string().uuid(),
  quantity: z.coerce.number().min(0),
})

export const deleteInventoryStructureSchema = z.object({
  materialId: z.string().uuid(),
  warehousePlaceId: z.string().uuid(),
})

export type SetInventoryStructureInput = z.infer<typeof setInventoryStructureSchema>
export type DeleteInventoryStructureInput = z.infer<typeof deleteInventoryStructureSchema>
