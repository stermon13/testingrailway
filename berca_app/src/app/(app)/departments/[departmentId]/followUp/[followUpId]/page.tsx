import {FollowUpDetail} from '@/components/custom/followUpDetail'
import {getFollowUpDetail} from '@/dal/followUps'
import {getAllRoleLevels} from '@/dal/roleLevel'
import {mapFollowUpDetail} from '../../../../../../mapper/followUps'
import {getSessionProfileFromCookieOrThrow} from '@/lib/sessionUtils'
import {mapRoleLevelOptions} from '@/types/roleLevel'
import {prismaClient} from '@/dal/prismaClient'
import {getDepartmentById} from '@/dal/department'
import {getDepartmentRoleInfo} from '@/lib/utils'
import {notFound} from 'next/navigation'

interface PageProps {
  params: Promise<{departmentId: string; followUpId: string}>
}

export default async function FollowUpDetailPage({params}: PageProps) {
  const {departmentId, followUpId} = await params

  const [
    department,
    followUpFromDAL,
    roleLevels,
    profile,
    statuses,
    urgencyTypes,
    followUpTypes,
    employees,
    contacts,
    departments,
  ] = await Promise.all([
    getDepartmentById(departmentId),
    getFollowUpDetail(followUpId).catch(() => null),
    getAllRoleLevels(),
    getSessionProfileFromCookieOrThrow(),
    prismaClient.status.findMany({where: {deleted: false}, orderBy: {name: 'asc'}, select: {id: true, name: true}}),
    prismaClient.urgencyType.findMany({
      where: {deleted: false},
      orderBy: {name: 'asc'},
      select: {id: true, name: true},
    }),
    prismaClient.followUpType.findMany({
      where: {deleted: false},
      orderBy: {name: 'asc'},
      select: {id: true, name: true},
    }),
    prismaClient.employee.findMany({
      where: {deleted: false},
      orderBy: [{firstName: 'asc'}, {lastName: 'asc'}],
      select: {id: true, firstName: true, lastName: true},
    }),
    prismaClient.contact.findMany({
      where: {deleted: false},
      orderBy: [{firstName: 'asc'}, {lastName: 'asc'}],
      select: {id: true, firstName: true, lastName: true},
    }),
    prismaClient.department.findMany({
      where: {deleted: false},
      orderBy: {name: 'asc'},
      select: {id: true, name: true},
    }),
  ])

  if (!department) return <p>Department not found</p>
  if (!followUpFromDAL) notFound()

  const followUp = mapFollowUpDetail(followUpFromDAL)
  const {currentUserRole, currentUserLevel} = getDepartmentRoleInfo(profile, department.name)
  const roleLevelOptions = mapRoleLevelOptions(roleLevels)
  const defaultVisibleRoleNames = [department.name]
  const employeeOptions = employees.map(e => ({id: e.id, name: `${e.firstName} ${e.lastName}`}))
  const contactOptions = contacts.map(c => ({id: c.id, name: `${c.firstName} ${c.lastName}`}))

  return (
    <main className="px-6 py-8 lg:px-10 lg:py-10">
      <div className="w-full max-w-none">
        <FollowUpDetail
          followUp={followUp}
          currentUserRole={currentUserRole}
          currentUserLevel={currentUserLevel}
          roleLevelOptions={roleLevelOptions}
          defaultVisibleRoleNames={defaultVisibleRoleNames}
          statusOptions={statuses}
          urgencyTypeOptions={urgencyTypes}
          followUpTypeOptions={followUpTypes}
          employeeOptions={employeeOptions}
          contactOptions={contactOptions}
          departmentId={departmentId}
          departmentOptions={departments}
          defaultVisibleDepartmentNames={[department.name]}
        />
      </div>
    </main>
  )
}
