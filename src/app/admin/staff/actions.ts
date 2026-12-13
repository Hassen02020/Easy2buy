"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { and, eq, ne } from "drizzle-orm";
import { requireStaff } from "@/lib/session";

const staffSchema = z.object({
  id:    z.coerce.number().optional(),
  name:  z.string().min(2).max(100),
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
  phone: z.string().max(30).optional().or(z.literal("")),
  role:  z.enum(["ADMIN", "AGENT", "LIVREUR"]),
});

/** Vrai s'il resterait au moins un ADMIN actif autre que `exceptId`. */
async function otherActiveAdminExists(exceptId: number): Promise<boolean> {
  const rows = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.role, "ADMIN"), eq(staff.active, true), ne(staff.id, exceptId)))
    .limit(1);
  return rows.length > 0;
}

export async function createStaff(fd: FormData) {
  await requireStaff(["ADMIN"]);
  const parsed = staffSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.errors[0].message };

  const { name, email, phone, role } = parsed.data;
  try {
    await db.insert(staff).values({ name, email, phone: phone || null, role, active: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("unique") || msg.includes("duplicate")) return { error: "Cet email est déjà utilisé." };
    return { error: "Erreur lors de la création." };
  }
  revalidatePath("/admin/staff");
}

export async function updateStaff(fd: FormData) {
  await requireStaff(["ADMIN"]);
  const parsed = staffSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.errors[0].message };

  const { id, name, email, phone, role } = parsed.data;
  if (!id) return { error: "ID manquant" };
  if (role !== "ADMIN" && !(await otherActiveAdminExists(id))) {
    const [current] = await db.select({ role: staff.role }).from(staff).where(eq(staff.id, id));
    if (current?.role === "ADMIN") return { error: "Impossible de retirer le dernier administrateur actif." };
  }

  try {
    await db.update(staff).set({ name, email, phone: phone || null, role }).where(eq(staff.id, id));
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("unique") || msg.includes("duplicate")) return { error: "Cet email est déjà utilisé." };
    return { error: "Erreur lors de la mise à jour." };
  }
  revalidatePath("/admin/staff");
}

export async function toggleStaffActive(fd: FormData) {
  await requireStaff(["ADMIN"]);
  const id     = parseInt(fd.get("id") as string, 10);
  const active = fd.get("active") === "true";
  if (isNaN(id)) return;
  if (!active && !(await otherActiveAdminExists(id))) {
    const [current] = await db.select({ role: staff.role }).from(staff).where(eq(staff.id, id));
    if (current?.role === "ADMIN") return; // refus : dernier administrateur actif
  }
  await db.update(staff).set({ active }).where(eq(staff.id, id));
  revalidatePath("/admin/staff");
}
