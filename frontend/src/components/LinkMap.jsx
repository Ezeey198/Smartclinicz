import { createContext, useContext } from "react";

// When a person holds several roles and two of them have a different page at the same address, one role's page moves to its own address
// (see roles/merge.js). The quick links on that role's dashboard must follow it, so each dashboard is shown inside the map of its own role.
export const LinkMap = createContext(null);
export const useRoleLink = () => { const m = useContext(LinkMap); return (to) => (m && m[to]) || to; };
