import 'server-only'
import type {Prisma} from '@/generated/prisma/client'
import {prismaClient} from '@/dal/prismaClient'
import {incrementInventoryStructureQuantity} from './inventoryStructure'

// This includes bundle powers the demand and quote screens, so it intentionally brings along the related material, source, and quote context in one query.
const materialDemandInclude = {
  Material: {
    select: {
      id: true,
      beNumber: true,
      name: true,
      shortDescription: true,
      isSerialTracked: true,
      InventoryOrder: {
        where: {deleted: false},
        select: {id: true, approved: true, shortDescription: true},
      },
      MaterialSupplier: {
        select: {
          companyId: true,
          Company: {
            select: {
              supplier: true,
              deleted: true,
            },
          },
        },
      },
      InventoryStructure: {
        orderBy: {quantity: 'asc'},
        select: {
          quantity: true,
          WarehousePlace: {
            select: {
              id: true,
              abbreviation: true,
              place: true,
              shelf: true,
              column: true,
              layer: true,
              layerPlace: true,
            },
          },
        },
      },
    },
  },
  MaterialDemandSource: {
    select: {
      id: true,
      sourceReferenceId: true,
      requiredQty: true,
      description: true,
      reservedQty: true,
      createdAt: true,
      fulfilled: true,
      MaterialDemandSourceType: {
        select: {
          name: true,
        },
      },
    },
    orderBy: {createdAt: 'desc'},
  },
  QuoteSupplierLine: {
    select: {
      id: true,
      quoteSupplierId: true,
      quantity: true,
      unitPrice: true,
      minQuantity: true,
      selected: true,
      QuoteSupplier: {
        select: {
          quoteNumber: true,
          companyId: true,
          validUntil: true,
          deliveryTimeDays: true,
          sent: true,
          received: true,
          acceptedForPOB: true,
          rejected: true,
          deleted: true,
          Company: {
            select: {
              name: true,
            },
          },
        },
      },
    },
    orderBy: {selected: 'desc'},
  },
} as const

export async function getMaterialDemands(includeFulfilled = false) {
  return prismaClient.materialDemand.findMany({
    include: {
      ...materialDemandInclude,
      MaterialDemandSource: {
        ...materialDemandInclude.MaterialDemandSource,
        // Optionally hide fulfilled sources in the demand view.
        where: includeFulfilled ? {} : {fulfilled: false},
      },
    },
    orderBy: [{Material: {beNumber: 'asc'}}, {createdAt: 'desc'}],
  })
}

export async function getMaterialDemandSourceReferenceLabels(
  entries: Array<{sourceTypeName: string; sourceReferenceId: string | null}>,
) {
  const labels: Record<string, string> = {}
  const inventoryOrderIds = new Set<string>()
  const projectStructureIds = new Set<string>()

  // Labels are batched by source type so the UI can render readable references without N+1 lookups.
  for (const entry of entries) {
    if (!entry.sourceReferenceId) continue
    const typeName = (entry.sourceTypeName ?? '').toLowerCase()
    if (typeName === 'inventoryorder') {
      inventoryOrderIds.add(entry.sourceReferenceId)
    } else if (typeName === 'projectbomstructure') {
      projectStructureIds.add(entry.sourceReferenceId)
    }
  }

  if (inventoryOrderIds.size > 0) {
    const inventoryOrders = await prismaClient.inventoryOrder.findMany({
      where: {id: {in: [...inventoryOrderIds]}},
      select: {
        id: true,
        orderNumber: true,
        shortDescription: true,
      },
    })

    for (const order of inventoryOrders) {
      labels[`inventoryorder:${order.id}`] = order.shortDescription?.trim() || order.orderNumber
    }
  }

  if (projectStructureIds.size > 0) {
    const structures = await prismaClient.projectBOMStructure.findMany({
      where: {id: {in: [...projectStructureIds]}},
      select: {
        id: true,
        shortDescription: true,
      },
    })

    for (const structure of structures) {
      labels[`projectbomstructure:${structure.id}`] = structure.shortDescription?.trim() || structure.id
    }
  }

  return labels
}

export async function getMaterialDemandMaterialOptions() {
  return prismaClient.material.findMany({
    where: {
      deleted: false,
      MaterialDemand: {
        is: null,
      },
    },
    select: {id: true, beNumber: true, name: true, shortDescription: true},
    orderBy: {beNumber: 'asc'},
  })
}

export async function ensureMaterialDemandForMaterial(materialId: string, tx?: Prisma.TransactionClient) {
  const db = tx ?? prismaClient
  // Every material gets exactly one demand row, so upsert keeps the relationship stable even if creation races happen.
  return db.materialDemand.upsert({
    where: {materialId},
    update: {},
    create: {
      id: crypto.randomUUID(),
      materialId,
      totalRequiredQty: 0,
      reservedQty: 0,
      createdAt: new Date(),
    },
  })
}

export async function ensureMaterialDemandSourceType(
  name: string,
  createdBy: string,
  description?: string,
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prismaClient
  const existing = await db.materialDemandSourceType.findFirst({where: {name}, select: {id: true}})
  if (existing) return existing.id

  const created = await db.materialDemandSourceType.create({
    data: {
      id: crypto.randomUUID(),
      name,
      description: description ?? null,
      createdAt: new Date(),
      createdBy,
    },
    select: {id: true},
  })
  return created.id
}

export async function createMaterialDemandSourceForInventoryOrder(params: {
  materialId: string
  inventoryOrderId: string
  requiredQty: number
  createdBy: string
  tx?: Prisma.TransactionClient
}) {
  const db = params.tx ?? prismaClient
  const materialDemand = await ensureMaterialDemandForMaterial(params.materialId, db)
  const sourceTypeId = await ensureMaterialDemandSourceType(
    'InventoryOrder',
    params.createdBy,
    'Approved inventory order request',
    db,
  )

  const existing = await db.materialDemandSource.findFirst({
    where: {sourceTypeId, sourceReferenceId: params.inventoryOrderId},
    select: {id: true, requiredQty: true, reservedQty: true, materialDemandId: true},
  })

  if (existing) {
    // When the source already exists, only the delta should flow into the demand totals.
    const delta = params.requiredQty - existing.requiredQty
    if (delta !== 0) {
      await db.materialDemandSource.update({
        where: {id: existing.id},
        data: {requiredQty: params.requiredQty},
      })
      if (delta !== 0) {
        // Keep the aggregate demand aligned with the updated source quantity.
        await db.materialDemand.update({
          where: {id: existing.materialDemandId},
          data: {totalRequiredQty: {increment: delta}},
        })
      }
    }
    return existing.id
  }

  const source = await db.materialDemandSource.create({
    data: {
      id: crypto.randomUUID(),
      materialDemandId: materialDemand.id,
      sourceTypeId,
      sourceReferenceId: params.inventoryOrderId,
      requiredQty: params.requiredQty,
      reservedQty: 0,
      createdAt: new Date(),
      createdBy: params.createdBy,
    },
    select: {id: true},
  })

  if (params.requiredQty > 0) {
    // Only positive requirements increase the aggregate demand quantity.
    await db.materialDemand.update({
      where: {id: materialDemand.id},
      data: {totalRequiredQty: {increment: params.requiredQty}},
    })
  }

  return source.id
}

export async function removeMaterialDemandSourceForInventoryOrder(params: {
  inventoryOrderId: string
  tx?: Prisma.TransactionClient
}) {
  const db = params.tx ?? prismaClient

  const sourceType = await db.materialDemandSourceType.findFirst({
    where: {name: 'InventoryOrder'},
    select: {id: true},
  })

  if (!sourceType) {
    return {removed: false}
  }

  const source = await db.materialDemandSource.findFirst({
    where: {sourceTypeId: sourceType.id, sourceReferenceId: params.inventoryOrderId},
    select: {id: true, materialDemandId: true, requiredQty: true, reservedQty: true},
  })

  if (!source) {
    return {removed: false}
  }

  const demand = await db.materialDemand.findUnique({
    where: {id: source.materialDemandId},
    select: {id: true, totalRequiredQty: true, reservedQty: true, materialId: true}, // add materialId
  })

  if (!demand) {
    await db.materialDemandSource.delete({where: {id: source.id}})
    return {removed: true}
  }

  const nextTotalRequiredQty = Math.max(demand.totalRequiredQty - source.requiredQty, 0)
  const currentReservedQty = demand.reservedQty ?? 0
  const sourceReservedQty = source.reservedQty ?? 0
  const nextReservedQty = Math.max(currentReservedQty - sourceReservedQty, 0)

  await db.materialDemand.update({
    where: {id: demand.id},
    data: {
      totalRequiredQty: nextTotalRequiredQty,
      reservedQty: nextReservedQty,
    },
  })

  await db.materialDemandSource.delete({where: {id: source.id}})

  // Add reserved qty back to inventory since the commitment is being removed.
  if (sourceReservedQty > 0) {
    await adjustInventoryStockForMaterial(demand.materialId, sourceReservedQty, db)
  }

  if (nextTotalRequiredQty === 0 && nextReservedQty === 0) {
    const sourceCount = await db.materialDemandSource.count({where: {materialDemandId: demand.id}})
    if (sourceCount === 0) {
      await db.materialDemand.delete({where: {id: demand.id}})
    }
  }

  return {removed: true}
}

export async function removeMaterialDemandForMaterial(materialId: string) {
  return prismaClient.materialDemand.deleteMany({
    where: {
      materialId,
      totalRequiredQty: 0,
      OR: [{reservedQty: 0}, {reservedQty: null}],
    },
  })
}

export async function syncMaterialDemandReservations(materialDemandId: string) {
  const demand = await prismaClient.materialDemand.findUnique({
    where: {id: materialDemandId},
    select: {
      id: true,
      totalRequiredQty: true,
      MaterialDemandSource: {
        select: {
          id: true,
          requiredQty: true,
          reservedQty: true,
          createdAt: true,
        },
        orderBy: [{createdAt: 'asc'}, {id: 'asc'}],
      },
      QuoteSupplierLine: {
        where: {selected: true},
        select: {quantity: true},
      },
    },
  })

  if (!demand) {
    throw new Error('MaterialDemand not found')
  }

  const selectedQty = demand.QuoteSupplierLine.reduce((sum, line) => sum + line.quantity, 0)

  if (selectedQty > demand.totalRequiredQty) {
    throw new Error('Selected quote quantities cannot exceed the total required quantity.')
  }

  // Allocate reserved quantities in source creation order.
  let remainingQty = selectedQty
  const nextReservations = demand.MaterialDemandSource.map(source => {
    const nextReservedQty = Math.min(source.requiredQty, remainingQty)
    remainingQty -= nextReservedQty
    return {
      id: source.id,
      reservedQty: nextReservedQty,
      currentReservedQty: source.reservedQty ?? 0,
    }
  })

  await prismaClient.$transaction(async tx => {
    await tx.materialDemand.update({
      where: {id: materialDemandId},
      data: {reservedQty: selectedQty},
    })

    for (const source of nextReservations) {
      if (source.currentReservedQty !== source.reservedQty) {
        await tx.materialDemandSource.update({
          where: {id: source.id},
          data: {reservedQty: source.reservedQty},
        })
      }
    }
  })

  return {
    selectedQty,
    allocatedQty: selectedQty - remainingQty,
    unallocatedQty: remainingQty,
    sourceCount: demand.MaterialDemandSource.length,
  }
}

export async function syncMaterialDemandFromIncomingAllocations(
  materialDemandId: string,
  employeeId: string,
  tx?: Prisma.TransactionClient,
) {
  const syncSourceOriginFeedback = async (
    db: Prisma.TransactionClient | typeof prismaClient,
    params: {
      sourceTypeName: string
      sourceReferenceId: string | null
      reservedQty: number
      fulfilled: boolean
      hasNotCorrect: boolean
      notCorrectReason: string | null
      now: Date
    },
  ) => {
    if (!params.sourceReferenceId) return

    const sourceType = params.sourceTypeName.toLowerCase()

    if (sourceType === 'inventoryorder') {
      await db.inventoryOrder.updateMany({
        where: {id: params.sourceReferenceId},
        data: {
          snapshotTakenAt: params.now,
          notCorrect: params.hasNotCorrect,
          notCorrectReason: params.hasNotCorrect ? params.notCorrectReason : null,
        },
      })
      return
    }

    const updateBomExecutionByProjectStructureId = async (projectBOMStructureId: string) => {
      const currentExecution = await db.bOMExecution.findUnique({
        where: {projectBOMStructureId},
        select: {completedDate: true},
      })

      if (!currentExecution) return

      const canUpdateExecutionQty = !currentExecution.completedDate
      const nextCompletedDate = currentExecution.completedDate ?? (params.fulfilled ? params.now : null)

      await db.bOMExecution.update({
        where: {projectBOMStructureId},
        data: {
          ...(canUpdateExecutionQty ? {purchaseReceivedQuantity: params.reservedQty} : {}),
          notCorrect: params.hasNotCorrect,
          notCorrectReason: params.hasNotCorrect ? params.notCorrectReason : null,
          completedDate: nextCompletedDate,
        },
      })
    }

    if (sourceType === 'projectbomstructure') {
      await updateBomExecutionByProjectStructureId(params.sourceReferenceId)
      return
    }

    if (sourceType === 'purchasebomstructure') {
      const purchaseStructure = await db.purchaseBOMStructure.findUnique({
        where: {id: params.sourceReferenceId},
        select: {projectBOMStructureId: true},
      })
      if (!purchaseStructure) return
      await updateBomExecutionByProjectStructureId(purchaseStructure.projectBOMStructureId)
    }
  }

  const apply = async (db: Prisma.TransactionClient | typeof prismaClient) => {
    const demand = await db.materialDemand.findUnique({
      where: {id: materialDemandId},
      select: {
        id: true,
        totalRequiredQty: true,
        reservedQty: true,
        MaterialDemandSource: {
          select: {
            id: true,
            sourceReferenceId: true,
            requiredQty: true,
            reservedQty: true,
            fulfilled: true,
            fulfilledAt: true,
            fulfilledBy: true,
            MaterialDemandSourceType: {
              select: {name: true},
            },
            IncomingDeliveryLineAllocation: {
              where: {deleted: false},
              select: {
                allocatedQty: true,
                IncomingDeliveryLine: {
                  select: {
                    deleted: true,
                    notCorrect: true,
                    notCorrectReason: true,
                  },
                },
              },
            },
          },
          orderBy: [{createdAt: 'asc'}, {id: 'asc'}],
        },
      },
    })

    if (!demand) {
      throw new Error('MaterialDemand not found')
    }

    const now = new Date()
    let nextTotalRequiredQty = 0
    let nextDemandReservedQty = 0

    for (const source of demand.MaterialDemandSource) {
      const activeAllocations = source.IncomingDeliveryLineAllocation.filter(a => !a.IncomingDeliveryLine?.deleted)

      const allocatedQty = activeAllocations.reduce((sum, a) => sum + a.allocatedQty, 0)

      const nextFulfilled = allocatedQty >= source.requiredQty

      const notCorrectAllocation = activeAllocations.find(a => a.IncomingDeliveryLine?.notCorrect)

      const hasNotCorrect = Boolean(notCorrectAllocation)
      const notCorrectReason = notCorrectAllocation?.IncomingDeliveryLine?.notCorrectReason?.trim() || null

      if (!nextFulfilled) {
        nextTotalRequiredQty += source.requiredQty
        nextDemandReservedQty += source.reservedQty ?? 0
      }

      const updates: {
        fulfilled?: boolean
        fulfilledAt?: Date | null
        fulfilledBy?: string | null
      } = {}

      if ((source.fulfilled ?? false) !== nextFulfilled) {
        updates.fulfilled = nextFulfilled
      }

      if (nextFulfilled) {
        if (!source.fulfilledAt) {
          updates.fulfilledAt = now
          updates.fulfilledBy = employeeId
        }
      } else {
        if (source.fulfilledAt !== null || source.fulfilledBy !== null) {
          updates.fulfilledAt = null
          updates.fulfilledBy = null
        }
      }

      if (Object.keys(updates).length > 0) {
        await db.materialDemandSource.update({
          where: {id: source.id},
          data: updates,
        })
      }

      await syncSourceOriginFeedback(db, {
        sourceTypeName: source.MaterialDemandSourceType.name,
        sourceReferenceId: source.sourceReferenceId,
        reservedQty: allocatedQty,
        fulfilled: nextFulfilled,
        hasNotCorrect,
        notCorrectReason,
        now,
      })
    }

    if (demand.totalRequiredQty !== nextTotalRequiredQty || (demand.reservedQty ?? 0) !== nextDemandReservedQty) {
      await db.materialDemand.update({
        where: {id: demand.id},
        data: {
          totalRequiredQty: nextTotalRequiredQty,
          reservedQty: nextDemandReservedQty,
        },
      })
    }

    return {
      materialDemandId: demand.id,
      totalRequiredQty: nextTotalRequiredQty,
    }
  }

  return tx ? apply(tx) : prismaClient.$transaction(apply)
}
// ─── MaterialDemandSource tracking ──────────────────────────────────────────────

/**
 * Create MaterialDemandSource entries when PurchaseBOM is approved.
 * Links ProjectBOMStructure origins to MaterialDemand via the material.
 *
 * @param projectBomStructureIds - IDs of ProjectBOMStructure records being approved for purchase
 * @param sourceTypeId - MaterialDemandSourceType ID (typically "ProjectBOMStructure")
 * @param createdBy - Employee ID creating the source tracking
 * @returns Array of created MaterialDemandSource records
 */
export async function createMaterialDemandSourcesForProjectBOMStructures(
  projectBomStructureIds: string[],
  sourceTypeId: string,
  createdBy: string,
) {
  if (projectBomStructureIds.length === 0) return []

  // Fetch ProjectBOMStructures with their material and BOMExecution info
  const projectBomStructures = await prismaClient.projectBOMStructure.findMany({
    where: {id: {in: projectBomStructureIds}},
    include: {
      BOMExecution: {select: {requiredQuantity: true}},
      Material: {select: {id: true}},
    },
  })

  const createdSources = []

  for (const struct of projectBomStructures) {
    if (!struct.Material) continue

    const requiredQty = struct.BOMExecution?.requiredQuantity ?? 0

    // Ensure MaterialDemand exists for this material
    const materialDemand = await ensureMaterialDemandForMaterial(struct.Material.id)

    const existingSource = await prismaClient.materialDemandSource.findFirst({
      where: {
        sourceTypeId,
        sourceReferenceId: struct.id,
      },
      select: {id: true, materialDemandId: true, requiredQty: true, reservedQty: true},
    })

    if (existingSource) {
      if ((existingSource.reservedQty ?? 0) === 0 && existingSource.requiredQty !== requiredQty) {
        const delta = requiredQty - existingSource.requiredQty
        await prismaClient.materialDemandSource.update({
          where: {id: existingSource.id},
          data: {requiredQty},
        })

        if (delta !== 0) {
          await prismaClient.materialDemand.update({
            where: {id: existingSource.materialDemandId},
            data: {totalRequiredQty: {increment: delta}},
          })
        }
      }
      continue
    }

    // Create MaterialDemandSource linking this ProjectBOMStructure to the demand
    const source = await prismaClient.materialDemandSource.create({
      data: {
        id: crypto.randomUUID(),
        materialDemandId: materialDemand.id,
        sourceTypeId,
        sourceReferenceId: struct.id,
        requiredQty,
        reservedQty: 0,
        createdAt: new Date(),
        createdBy,
      },
    })

    if (requiredQty > 0) {
      await prismaClient.materialDemand.update({
        where: {id: materialDemand.id},
        data: {totalRequiredQty: {increment: requiredQty}},
      })
    }

    createdSources.push(source)
  }

  return createdSources
}

/**
 * Update MaterialDemandSource reserved quantities for a material demand source reference.
 * Tracks the allocation of quantity from the demand source to the chosen supplier.
 *
 * @param materialDemandId - ID of MaterialDemand
 * @param sourceReferenceId - Source reference ID to update
 * @param reservedQty - Quantity being reserved at supplier level
 */
export async function updateMaterialDemandSourceReservedQty(
  materialDemandId: string,
  sourceReferenceId: string,
  reservedQty: number,
) {
  return prismaClient.materialDemandSource.updateMany({
    where: {
      materialDemandId,
      sourceReferenceId,
    },
    data: {
      reservedQty,
    },
  })
}

/**
 * Get all MaterialDemandSource records for a material, showing allocation breakdown.
 *
 * @param materialId - Material ID
 * @returns MaterialDemand with all source allocations
 */
export async function getMaterialDemandWithSources(materialId: string) {
  return prismaClient.materialDemand.findUnique({
    where: {materialId},
    include: {
      Material: {select: {id: true, beNumber: true, name: true}},
      MaterialDemandSource: {
        select: {
          id: true,
          sourceTypeId: true,
          sourceReferenceId: true,
          requiredQty: true,
          reservedQty: true,
          createdAt: true,
          createdBy: true,
        },
      },
      QuoteSupplierLine: {
        select: {
          id: true,
          quantity: true,
          selected: true,
        },
      },
    },
  })
}

/**
 * Validate that MaterialDemandSource allocations don't exceed total demand.
 *
 * @param materialDemandId - ID of MaterialDemand to validate
 * @returns {valid: boolean, message: string}
 */
export async function validateMaterialDemandSourceAllocation(materialDemandId: string) {
  const demand = await prismaClient.materialDemand.findUnique({
    where: {id: materialDemandId},
    include: {
      MaterialDemandSource: {select: {requiredQty: true}},
    },
  })

  if (!demand) return {valid: false, message: 'MaterialDemand not found'}

  const totalSourceRequired = demand.MaterialDemandSource.reduce((sum, src) => sum + src.requiredQty, 0)

  if (totalSourceRequired > demand.totalRequiredQty) {
    return {
      valid: false,
      message: `Source allocations (${totalSourceRequired}) exceed total required (${demand.totalRequiredQty})`,
    }
  }

  return {valid: true, message: 'Allocation valid'}
}

export async function adjustInventoryStockForMaterial(
  materialId: string,
  delta: number,
  tx?: Prisma.TransactionClient,
  warehousePlaceId?: string,
) {
  if (delta === 0) return
  const db = tx ?? prismaClient

  // If a target warehouse place is provided, create or update that specific structure.
  if (warehousePlaceId) {
    await incrementInventoryStructureQuantity(materialId, warehousePlaceId, delta, db)
    return
  }

  // Otherwise, fall back to updating the first available inventoryStructure for the material.
  const inventoryStructure = await db.inventoryStructure.findFirst({
    where: {materialId},
    orderBy: {quantity: 'asc'},
    select: {materialId: true, warehousePlaceId: true, quantity: true},
  })

  if (!inventoryStructure) return

  await db.inventoryStructure.update({
    where: {
      materialId_warehousePlaceId: {
        materialId: inventoryStructure.materialId,
        warehousePlaceId: inventoryStructure.warehousePlaceId,
      },
    },
    data: {quantity: Math.max(inventoryStructure.quantity + delta, 0)},
  })
}

export async function updateMaterialDemandSourceReservedQtyWithStockSync(params: {
  sourceId: string
  materialDemandId: string
  newReservedQty: number
  employeeId: string
  tx?: Prisma.TransactionClient
}) {
  const db = params.tx ?? prismaClient

  const source = await db.materialDemandSource.findUnique({
    where: {id: params.sourceId},
    select: {
      id: true,
      reservedQty: true,
      requiredQty: true,
      fulfilled: true,
      fulfilledAt: true,
      materialDemandId: true,
      sourceReferenceId: true,
      MaterialDemandSourceType: {
        select: {name: true},
      },
      MaterialDemand: {
        select: {
          reservedQty: true,
          materialId: true,
          Material: {select: {isSerialTracked: true}},
        },
      },
    },
  })

  if (!source) throw new Error('Source not found.')
  if (source.materialDemandId !== params.materialDemandId) {
    throw new Error('Source does not belong to this demand.')
  }

  if (source.MaterialDemand.Material.isSerialTracked && params.newReservedQty > source.requiredQty) {
    throw new Error('Reserved quantity cannot exceed required quantity for serial-tracked materials.')
  }

  const currentReservedQty = source.reservedQty ?? 0
  const delta = params.newReservedQty - currentReservedQty
  const wasAlreadyFulfilled = source.fulfilled ?? false
  const nextFulfilled = params.newReservedQty >= source.requiredQty

  const sourceUpdates: {
    reservedQty: number
    fulfilled: boolean
    fulfilledAt?: Date | null
    fulfilledBy?: string | null
  } = {
    reservedQty: params.newReservedQty,
    fulfilled: nextFulfilled,
  }

  if (nextFulfilled && !wasAlreadyFulfilled) {
    sourceUpdates.fulfilledAt = new Date()
    sourceUpdates.fulfilledBy = params.employeeId
  } else if (!nextFulfilled && wasAlreadyFulfilled) {
    sourceUpdates.fulfilledAt = null
    sourceUpdates.fulfilledBy = null
  }

  await db.materialDemandSource.update({
    where: {id: params.sourceId},
    data: sourceUpdates,
  })

  const sources = await db.materialDemandSource.findMany({
    where: {materialDemandId: params.materialDemandId},
    select: {requiredQty: true, reservedQty: true, fulfilled: true},
  })

  const activeSources = sources.filter(s => !s.fulfilled)
  const totalRequiredQty = activeSources.reduce((sum, s) => sum + s.requiredQty, 0)
  const reservedQty = activeSources.reduce((sum, s) => sum + (s.reservedQty ?? 0), 0)

  await db.materialDemand.update({
    where: {id: params.materialDemandId},
    data: {totalRequiredQty, reservedQty},
  })

  if (delta !== 0) {
    const sourceTypeName = source.MaterialDemandSourceType.name
    const isInventoryOrderSource = sourceTypeName === 'InventoryOrder' && source.sourceReferenceId !== null

    if (isInventoryOrderSource) {
      const inventoryOrder = await db.inventoryOrder.findUnique({
        where: {id: source.sourceReferenceId!},
        select: {shortDescription: true},
      })
      const isLowStock = (inventoryOrder?.shortDescription ?? '').toLowerCase().startsWith('low-stock request for')
      // Low-stock orders bring stock in — reserving more means more has arrived, so stock increases.
      if (isLowStock) {
        await adjustInventoryStockForMaterial(source.MaterialDemand.materialId, delta, db)
      }
    } else {
      // All other sources pull from existing stock — reserving more decreases available stock.
      await adjustInventoryStockForMaterial(source.MaterialDemand.materialId, -delta, db)
    }
  }
}
