export interface MaterialInventoryLine {
  materialId: string
  beNumber: string
  name: string | null
  shortDescription: string
  quantity: number
}

export interface MappedWarehousePlace {
  id: string
  abbreviation: string
  place: string | null
  shelf: string | null
  column: string | null
  layer: string | null
  layerPlace: string | null
  information: string | null
  multipleMaterial: boolean
  quantityInStock: number
  createdAt: string
  createdBy: string
  createdByName: string
  deleted: boolean
  deletedAt: string | null
  deletedBy: string | null
  materials?: MaterialInventoryLine[]
}

export interface WarehousePlaceOption {
  id: string
  label: string
  abbreviation: string | null
  place: string | null
  shelf: string | null
  column: string | null
  layer: string | null
  layerPlace: string | null
}
