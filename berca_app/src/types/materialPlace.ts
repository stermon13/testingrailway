export interface MappedMaterialPlace {
  id: string
  abbreviation: string
  place: string | null
  shelf: string | null
  column: string | null
  layer: string | null
  layerPlace: string | null
  information: string | null
  quantityInStock: number
  createdAt: string
  createdBy: string
  createdByName: string
  deleted: boolean
  deletedAt: string | null
  deletedBy: string | null
  deletedByName: string | null
}
