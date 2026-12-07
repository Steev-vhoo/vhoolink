"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { profiles } from "@/db/schema";
import { requireUser } from "@/lib/dal";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const ProfileInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  kind: z.enum(["person", "company"]),
  linkedinUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => v === "" || /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|company)\/[^/\s]+\/?/i.test(v),
      "Use a linkedin.com/in/… or linkedin.com/company/… URL",
    )
    .transform((v) => v || null),
  headline: optionalText(300),
});

export type CreateProfileState = { error?: string; ok?: boolean };

export async function createProfile(
  _prev: CreateProfileState,
  formData: FormData,
): Promise<CreateProfileState> {
  const user = await requireUser();
  const parsed = ProfileInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const [created] = await getDb()
    .insert(profiles)
    .values({ ...parsed.data, userId: user.id })
    .returning({ id: profiles.id });
  revalidatePath("/dashboard");
  redirect(`/profiles/${created.id}`);
}
