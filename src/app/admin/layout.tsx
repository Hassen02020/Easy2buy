import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { ADMIN_PATH_HEADER, allowedRolesFor, defaultAdminRedirect } from "@/lib/page-permissions";

export const dynamic = "force-dynamic";

/**
 * Garde serveur de toutes les pages /admin : le middleware ne lit que le jeton signé ;
 * ici on revérifie EN BASE (compte actif, rôle courant, mot de passe non changé) avant d'afficher quoi que ce soit.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = (await headers()).get(ADMIN_PATH_HEADER) ?? "";

  if (path !== "/admin/login") {
    const session = await getSession();
    if (!session) redirect("/admin/login");

    const allowed = allowedRolesFor(path);
    if (allowed && !allowed.includes(session.role)) redirect(defaultAdminRedirect(session.role));
  }

  return <>{children}</>;
}
