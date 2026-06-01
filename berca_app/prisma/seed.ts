import 'dotenv/config'
import {randomUUID} from 'crypto'
import {seedDev} from './seedDev'
import {seedProd} from './seedProd'
import {env} from 'process'
import {PrismaClient} from '@/generated/prisma/client'

async function seedInventoryStructure(prisma: PrismaClient) {
  const createdBy = await resolveCreatedBy(prisma)
  const unassigned = await ensureUnassignedPlace(prisma, createdBy)

  const materials = await prisma.inventory.findMany({
    where: {deleted: false},
    distinct: ['materialId'],
    select: {materialId: true},
  })

  if (materials.length === 0) {
    console.log('No Inventory rows found; UNASSIGNED place ensured only.')
    return
  }

  const seeded = await prisma.inventoryStructure.createMany({
    data: materials.map(({materialId}) => ({
      id: randomUUID(),
      materialId,
      warehousePlaceId: unassigned.id,
      quantity: 0,
    })),
    skipDuplicates: true,
  })

  console.log(`Ensured UNASSIGNED place ${unassigned.id} and seeded ${seeded.count} inventory-structure rows.`)
}

async function resolveCreatedBy(prisma: PrismaClient) {
  const configured = env.MIGRATION_EMPLOYEE_ID ?? env.SYSTEM_EMPLOYEE_ID
  if (configured) return configured

  const employee = await prisma.employee.findFirst({
    select: {id: true},
    orderBy: {createdAt: 'asc'},
  })

  if (!employee) {
    throw new Error(
      'Cannot create the UNASSIGNED warehouse place: no employee found and no MIGRATION_EMPLOYEE_ID/SYSTEM_EMPLOYEE_ID set.',
    )
  }

  return employee.id
}

async function ensureUnassignedPlace(prisma: PrismaClient, createdBy: string) {
  const existing = await prisma.warehousePlace.findFirst({
    where: {abbreviation: 'UNASSIGNED'},
    select: {id: true},
  })

  if (existing) return existing

  return prisma.warehousePlace.create({
    data: {
      id: randomUUID(),
      abbreviation: 'UNASSIGNED',
      place: 'Unassigned',
      createdAt: new Date(),
      createdBy,
    },
    select: {id: true},
  })
}

const runtimeEnv = env.NODE_ENV ?? 'development'
const client = new PrismaClient()

const seedFunction = runtimeEnv === 'development' ? seedDev : seedProd

seedFunction(client)
  .then(async () => {
    console.log('Running temporary inventory-structure backfill...')
    await seedInventoryStructure(client)
    await client.$disconnect()
    console.log('Successfully seeded')
  })
  .catch(async error => {
    console.error(error)
    await client.$disconnect()
    process.exit(1)
  })
