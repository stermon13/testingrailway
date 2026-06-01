import {ProjectTable} from '@/components/custom/projectTable'
import {getProjects, getProjectTypes} from '@/dal/projects'
import {mapProjectList} from '@/mapper/projects'
import {getSessionProfileFromCookieOrThrow} from '@/lib/sessionUtils'
import {getEmployees} from '@/dal/employees'
import {mapEmployee} from '@/mapper/employees'
import {getCompanies} from '@/dal/companies'
import {getDepartmentById} from '@/dal/department'
import {getDepartmentRoleInfo} from '@/lib/utils'

interface PageProps {
  params: Promise<{departmentId: string}>
}

export default async function ProjectsPage({params}: PageProps) {
  const {departmentId} = await params

  const [department, projectsFromDAL, employeesFromDAL, projectTypes, companies, profile] = await Promise.all([
    getDepartmentById(departmentId),
    getProjects(),
    getEmployees(),
    getProjectTypes(),
    getCompanies(),
    getSessionProfileFromCookieOrThrow(),
  ])

  if (!department) return <p>Department not found</p>

  const {currentUserRole, currentUserLevel} = getDepartmentRoleInfo(profile, department.name)
  const isAdmin = currentUserRole === 'Administrator' || currentUserLevel >= 100
  const currentEmployeeId = profile.id

  const allProjects = projectsFromDAL.map(mapProjectList)
  const projects =
    isAdmin || (currentUserLevel >= 60 && currentUserRole === 'Project Role') || currentUserRole === 'Management Role'
      ? allProjects
      : allProjects.filter(p => p.projectEmployees.some(pe => pe.employeeId === currentEmployeeId))

  const projectTypeOptions = projectTypes.map(t => ({id: t.id, name: t.name}))
  const companyOptions = companies.map(c => ({id: c.id, name: c.name, deleted: c.deleted}))
  const employees = employeesFromDAL.map(mapEmployee)
  const employeeOptions = employees.map(e => ({id: e.id, name: `${e.firstName} ${e.lastName}`}))

  return (
    <main className="px-6 py-8 lg:px-10 lg:py-10">
      <div className="w-full max-w-none">
        <div className="mb-8">
          <h1 className="text-lg font-semibold text-foreground">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage project records and assignments</p>
        </div>

        <ProjectTable
          initialProjects={projects}
          projectTypes={projectTypeOptions}
          companies={companyOptions}
          currentUserRole={currentUserRole}
          currentUserLevel={currentUserLevel}
          employees={employeeOptions}
          departmentId={departmentId}
        />
      </div>
    </main>
  )
}
