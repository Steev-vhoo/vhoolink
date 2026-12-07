"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  createProfile,
  type CreateProfileState,
} from "@/app/dashboard/actions";

const input =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";

export function CreateProfileForm() {
  const [state, action, pending] = useActionState<CreateProfileState, FormData>(
    createProfile,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <input name="name" required placeholder="Name (e.g. Jane Doe)" className={input} />
        <select name="kind" defaultValue="person" className={input}>
          <option value="person">Person</option>
          <option value="company">Company page</option>
        </select>
      </div>
      <input
        name="linkedinUrl"
        type="url"
        placeholder="https://www.linkedin.com/in/your-handle"
        className={input}
      />
      <input
        name="headline"
        placeholder="Headline (optional), e.g. Founder @ Acme · Climate tech"
        className={input}
      />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="justify-self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Saving…" : "Add profile"}
      </button>
    </form>
  );
}
