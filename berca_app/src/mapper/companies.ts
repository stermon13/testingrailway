import type {Company, CompanyAddress, Employee, Prisma} from '@/generated/prisma/client'
import type {
  CompanyDetailData,
  MappedCompany,
  MappedCompanyAddress,
  MappedCompanyContact,
  MappedCompanyProject,
} from '@/types/company'
import type {VisibilityWithRoleLevel} from '@/mapper/visibilityForRole'
import {mapVisibility} from '@/mapper/visibilityForRole'

type AddressWithCountry = CompanyAddress & {
  Country?: {id: string; name: string} | null
}

type CompanyWithRelations = Company & {
  Company: Company | null
  Employee: Pick<Employee, 'id' | 'firstName' | 'lastName'>
  Employee_Company_deletedByToEmployee: Pick<Employee, 'id' | 'firstName' | 'lastName'> | null
  CompanyAddress: AddressWithCountry[]
  Target: {
    id: string
    VisibilityForRole: VisibilityWithRoleLevel[]
  }
}

function mapAddress(a: AddressWithCountry): MappedCompanyAddress {
  return {
    id: a.id,
    street: a.street,
    houseNumber: a.houseNumber,
    busNumber: a.busNumber,
    zipCode: a.zipCode,
    place: a.place,
    typeAddress: a.typeAddress,
    countryId: a.countryId ?? null,
    countryName: a.Country?.name ?? null,
    // Normalize dates to ISO strings for the client.
    createdAt: a.createdAt.toISOString(),
    createdBy: a.createdBy,
    companyId: a.companyId,
    deleted: a.deleted,
    deletedAt: a.deletedAt?.toISOString() ?? null,
    deletedBy: a.deletedBy,
    info: a.info,
  }
}

export function mapCompany(c: CompanyWithRelations): MappedCompany {
  return {
    id: c.id,
    name: c.name,
    officialName: c.officialName,
    number: c.number,
    idOld: c.idOld ?? null,
    mail: c.mail,
    businessPhone: c.businessPhone,
    website: c.website,
    vatNumber: c.vatNumber,
    bankNumber: c.bankNumber,
    iban: c.iban,
    bic: c.bic,
    becraCustomerNumber: c.becraCustomerNumber,
    becraWebsiteLogin: c.becraWebsiteLogin,
    supplier: c.supplier,
    preferredSupplier: c.preferredSupplier,
    companyActive: c.companyActive,
    newsLetter: c.newsLetter,
    customer: c.customer,
    potentialCustomer: c.potentialCustomer,
    headQuarters: c.headQuarters,
    potentialSubContractor: c.potentialSubContractor,
    subContractor: c.subContractor,
    notes: c.notes,
    createdAt: c.createdAt.toISOString(),
    createdBy: c.createdBy,
    createdByName: `${c.Employee.firstName} ${c.Employee.lastName}`,
    companyId: c.companyId,
    parentCompanyName: c.Company?.name ?? null,
    deleted: c.deleted,
    deletedAt: c.deletedAt?.toISOString() ?? null,
    deletedBy: c.deletedBy,
    deletedByName: c.Employee_Company_deletedByToEmployee
      ? `${c.Employee_Company_deletedByToEmployee.firstName} ${c.Employee_Company_deletedByToEmployee.lastName}`
      : null,
    addresses: c.CompanyAddress.map(mapAddress),
    targetId: c.Target.id,
    visibilityForRoles: c.Target.VisibilityForRole.map(mapVisibility),
  }
}

// ── Detail mapper ─────────────────────────────────────────────────────────────
type CompanyDetailPayload = Prisma.CompanyGetPayload<{
  include: {
    Employee: {select: {id: true; firstName: true; lastName: true}}
    Company: {select: {id: true; name: true}}
    other_Company: {select: {id: true; name: true; number: true; companyActive: true}}
    CompanyAddress: {include: {Country: {select: {id: true; name: true}}}}
    CompanyContact: {
      include: {
        CompanyAddress: {
          // Include address details so company-contact links can show locations.
          include: {
            Country: {select: {name: true}}
          }
        }
        Contact: {
          select: {
            id: true
            firstName: true
            lastName: true
            mail1: true
            mail2: true
            mail3: true
            generalPhone: true
            mobilePhone: true
            homePhone: true
            active: true
          }
        }
        Employee: {select: {firstName: true; lastName: true}}
      }
    }
    Project: {
      include: {
        ProjectType: {select: {name: true}}
        Employee: {select: {firstName: true; lastName: true}}
      }
    }
    Target: {
      include: {
        VisibilityForRole: {
          include: {RoleLevel: {include: {Role: true; SubRole: true}}}
        }
      }
    }
  }
}>

function mapDetailAddress(a: CompanyDetailPayload['CompanyAddress'][number]): MappedCompanyAddress {
  return {
    id: a.id,
    street: a.street,
    houseNumber: a.houseNumber,
    busNumber: a.busNumber,
    zipCode: a.zipCode,
    place: a.place,
    typeAddress: a.typeAddress,
    countryId: a.countryId ?? null,
    countryName: (a as {Country?: {name: string} | null}).Country?.name ?? null,
    createdAt: a.createdAt.toISOString(),
    createdBy: a.createdBy,
    companyId: a.companyId,
    deleted: a.deleted,
    deletedAt: a.deletedAt?.toISOString() ?? null,
    deletedBy: a.deletedBy,
    info: a.info,
  }
}

function mapContact(cc: CompanyDetailPayload['CompanyContact'][number]): MappedCompanyContact {
  return {
    id: cc.id,
    startedDate: cc.startedDate.toISOString(),
    endDate: cc.endDate?.toISOString() ?? null,
    roleWithCompany: cc.roleWithCompany,
    createdAt: cc.createdAt.toISOString(),
    createdByName: `${cc.Employee.firstName} ${cc.Employee.lastName}`,
    deleted: cc.deleted,
    contact: {
      id: cc.Contact.id,
      firstName: cc.Contact.firstName,
      lastName: cc.Contact.lastName,
      mail1: cc.Contact.mail1,
      mail2: cc.Contact.mail2,
      mail3: cc.Contact.mail3,
      generalPhone: cc.Contact.generalPhone,
      mobilePhone: cc.Contact.mobilePhone,
      homePhone: cc.Contact.homePhone,
      active: cc.Contact.active,
    },
    companyAddressId: cc.companyAddressId,
    // Inline the address label for UI display.
    companyAddress: cc.CompanyAddress
      ? {
          id: cc.CompanyAddress.id,
          typeAddress: cc.CompanyAddress.typeAddress,
          street: cc.CompanyAddress.street,
          houseNumber: cc.CompanyAddress.houseNumber,
          busNumber: cc.CompanyAddress.busNumber,
          zipCode: cc.CompanyAddress.zipCode,
          place: cc.CompanyAddress.place,
          countryName: cc.CompanyAddress.Country?.name ?? null,
        }
      : null,
  }
}

function mapProject(p: CompanyDetailPayload['Project'][number]): MappedCompanyProject {
  return {
    id: p.id,
    projectNumber: p.projectNumber,
    projectName: p.projectName,
    startDate: p.startDate?.toISOString() ?? null,
    endDate: p.endDate?.toISOString() ?? null,
    isOpen: p.isOpen,
    isClosed: p.isClosed,
    isMainProject: p.isMainProject,
    isIntern: p.isIntern,
    projectTypeName: p.ProjectType.name,
    createdByName: `${p.Employee.firstName} ${p.Employee.lastName}`,
    createdAt: p.createdAt.toISOString(),
  }
}

export function mapCompanyDetail(c: CompanyDetailPayload): CompanyDetailData {
  return {
    id: c.id,
    name: c.name,
    officialName: c.officialName,
    number: c.number,
    idOld: c.idOld ?? null,
    mail: c.mail,
    businessPhone: c.businessPhone,
    website: c.website,
    vatNumber: c.vatNumber,
    bankNumber: c.bankNumber,
    iban: c.iban,
    bic: c.bic,
    becraCustomerNumber: c.becraCustomerNumber,
    becraWebsiteLogin: c.becraWebsiteLogin,
    notes: c.notes,
    supplier: c.supplier,
    preferredSupplier: c.preferredSupplier,
    companyActive: c.companyActive,
    newsLetter: c.newsLetter,
    customer: c.customer,
    potentialCustomer: c.potentialCustomer,
    headQuarters: c.headQuarters,
    potentialSubContractor: c.potentialSubContractor,
    subContractor: c.subContractor,
    createdAt: c.createdAt.toISOString(),
    createdByName: `${c.Employee.firstName} ${c.Employee.lastName}`,
    deleted: c.deleted,
    companyId: c.companyId,
    parentCompanyName: c.Company?.name ?? null,
    targetId: c.Target.id,
    addresses: c.CompanyAddress.map(mapDetailAddress),
    contacts: c.CompanyContact.map(mapContact),
    projects: c.Project.map(mapProject),
    subsidiaries: c.other_Company.map(s => ({
      id: s.id,
      name: s.name,
      number: s.number,
      companyActive: s.companyActive,
    })),
    // Inline role/subrole labels for visibility controls.
    visibilityForRoles: c.Target.VisibilityForRole.map(v => ({
      id: v.id,
      visible: v.visible,
      roleLevelId: v.roleLevelId,
      targetId: v.targetId,
      roleName: v.RoleLevel.Role.name,
      subRoleName: v.RoleLevel.SubRole.name,
      subRoleLevel: v.RoleLevel.SubRole.level,
    })),
  }
}
