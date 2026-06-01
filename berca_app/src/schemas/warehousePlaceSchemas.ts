import {z} from 'zod/v4'

export const warehousePlaceSchema = z.object({
  id: z.string().uuid(),
  abbreviation: z.string().max(255),
  beNumber: z.string().max(255).nullable().optional(),
  serialTrackedId: z.string().optional(),
  multipleMaterial: z.boolean(),
  place: z.string().max(255).optional(),
  shelf: z.string().max(255).optional(),
  column: z.string().max(255).optional(),
  layer: z.string().max(255).optional(),
  layerPlace: z.string().max(255).optional(),
  information: z.string().max(255).optional(), // quantityInStock is computed from InventoryStructure; make it optional on API input
  // Optional material assignments: materialId + quantity per warehouse place
  materials: z
    .array(z.object({ materialId: z.string().uuid(), quantity: z.number().min(0) }))
    .optional(),
})

export const createWarehousePlaceSchema = warehousePlaceSchema
export const updateWarehousePlaceSchema = warehousePlaceSchema.partial().extend({
  id: z.string().uuid(),
})
export const deleteWarehousePlaceSchema = z.object({
  id: z.string().uuid(),
})
