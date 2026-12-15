import { getPermissionSections } from '@proton/account/organizationRoles/permissionSections';

/** A role's permissions by section, in the Permissions dropdown */
const PermissionsList = ({ permissions }: { permissions: string[] }) => (
    <div className="py-2">
        {getPermissionSections(permissions).map((section, index) => (
            <section key={section.id} className={index > 0 ? 'mt-2' : undefined}>
                <h3 className="flex flex-nowrap items-center gap-2 px-4 py-1 m-0 text-rg">
                    <span className="text-sm text-semibold text-uppercase color-hint shrink-0">{section.title}</span>
                    <span aria-hidden="true" className="flex-1 border-bottom border-weak" />
                </h3>
                <ul className="my-0 pl-8 pr-4">
                    {section.rows.map((row) => (
                        <li key={row.id} className="py-1">
                            <span className="text-semibold">{row.label}:</span>{' '}
                            <span className="color-weak">{row.actions.join(', ')}</span>
                        </li>
                    ))}
                </ul>
            </section>
        ))}
    </div>
);

export default PermissionsList;
