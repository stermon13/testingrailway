import {ContactDetail} from '@/components/custom/contactDetail'
import {getContactDetail} from '@/dal/contacts'
import {getFunctions} from '@/dal/functions'
import {getDepartmentExterns} from '@/dal/departmentExterns'
import {getTitles} from '@/dal/titles'
import {getAllRoleLevels} from '@/dal/roleLevel'
import {mapContactDetail} from '../../../../../../mapper/contacts'
import {getSessionProfileFromCookieOrThrow} from '@/lib/sessionUtils'
import {mapRoleLevelOptions} from '@/types/roleLevel'
import {prismaClient} from '@/dal/prismaClient'
import {getDepartmentById} from '@/dal/department'
import {getDepartmentRoleInfo} from '@/lib/utils'
import {notFound} from 'next/navigation'
import {getCountries} from '@/dal/countries'

interface PageProps {
  params: Promise<{departmentId: string; contactId: string}>
}

export default async function ContactDetailPage({params}: PageProps) {
  const {departmentId, contactId} = await params

  const [department, contactFromDAL, roleLevels, profile, functions, departmentExterns, titles, companies, countries] =
    await Promise.all([
      getDepartmentById(departmentId),
      getContactDetail(contactId).catch(() => null),
      getAllRoleLevels(),
      getSessionProfileFromCookieOrThrow(),
      getFunctions(),
      getDepartmentExterns(),
      getTitles(),
      prismaClient.company.findMany({where: {deleted: false}, orderBy: {name: 'asc'}, select: {id: true, name: true}}),
      getCountries(),
    ])

  if (!department) return <p>Department not found</p>
  if (!contactFromDAL) notFound()

  const contact = mapContactDetail(contactFromDAL)
  const {currentUserRole, currentUserLevel} = getDepartmentRoleInfo(profile, department.name)
  const roleLevelOptions = mapRoleLevelOptions(roleLevels)
  const defaultVisibleRoleNames = [department.name]

  return (
    <main className="px-6 py-8 lg:px-10 lg:py-10">
      <div className="w-full max-w-none">
        <ContactDetail
          contact={contact}
          currentUserRole={currentUserRole}
          currentUserLevel={currentUserLevel}
          roleLevelOptions={roleLevelOptions}
          defaultVisibleRoleNames={defaultVisibleRoleNames}
          functionOptions={functions ?? []}
          departmentExternOptions={departmentExterns ?? []}
          titleOptions={titles ?? []}
          companyOptions={companies}
          departmentId={departmentId}
          countryOptions={countries}
        />
      </div>
    </main>
  )
}
