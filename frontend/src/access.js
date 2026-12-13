// A person can hold several roles (user.roles); user.role is only the main one. Everything that asks "may this person do X" must look at all of them.
export const rolesOf = (user) => (user && (user.roles || (user.role ? [user.role] : []))) || [];
export const hasRole = (user, ...wanted) => rolesOf(user).some((r) => wanted.includes(r));
export const isClinicAdmin = (user) => hasRole(user, "admin");
// May stamp a document: the clinic admin, or any one of the roles the document lists.
export const canStampDoc = (user, allowed = []) => isClinicAdmin(user) || hasRole(user, ...allowed);
