export interface MappedInventory {
  id: string
  materialId: string
  beNumber: string
  shortDescription: string
  longDescription: string
  minQuantityInStock: number
  maxQuantityInStock: number
  information: string
  valid: boolean
  noValidDate: string
  createdAt: string
  createdBy: string
  createdByName: string
  materialName: string | null
  materialDescription: string
  deleted: boolean
  deletedAt: string | null
  deletedBy: string | null
  /** All warehouse locations this material is stocked at */
  locations: MappedInventoryStructure[]
  /** Sum of all locations[].quantity — derived, not stored on Inventory */
  totalQuantityInStock: number
}

export interface MappedInventoryStructure {
  materialId: string
  warehousePlaceId: string
  quantity: number
  /** Human-readable label built from WarehousePlace fields */
  label: string
  abbreviation: string
}
