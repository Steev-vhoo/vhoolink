"use client";

import { useActionState } from "react";
import { updateProfileDetails, type ActionResult } from "@/app/profiles/[id]/actions";
import type { Profile } from "@/db/schema";
import { inputClass, primaryButton } from "@/components/ui";

export function ProfileDetailsForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(
    updateProfileDetails.bind(null, profile.id),
    {},
  );
  const label = "text-xs font-medium uppercase tracking-wide text-zinc-500";

  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1">
        <span className={label}>Name</span>
        <input name="name" required defaultValue={profile.name} className={inputClass} />
      </label>
      <label className="grid gap-1">
        <span className={label}>LinkedIn URL</span>
        <input name="linkedinUrl" type="url" defaultValue={profile.linkedinUrl ?? ""} className={inputClass} />
      </label>
      <label className="grid gap-1">
        <span className={label}>Headline</span>
        <input name="headline" defaultValue={profile.headline ?? ""} className={inputClass} />
      </label>
      <label className="grid gap-1">
        <span className={label}>Audience</span>
        <input
          name="audience"
          defaultValue={profile.audience ?? ""}
          placeholder="Who you write for, e.g. early-stage founders in Africa"
          className={inputClass}
        />
      </label>
      <label className="grid gap-1">
        <span className={label}>About</span>
        <textarea
          name="about"
          rows={5}
          defaultValue={profile.about ?? ""}
          placeholder="Paste your LinkedIn About section. It gives Claude context on who you are."
          className={inputClass}
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save details"}
        </button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.message && !pending && (
          <span className="text-sm text-green-700 dark:text-green-400">{state.message}</span>
        )}
      </div>
    </form>
  );
}
