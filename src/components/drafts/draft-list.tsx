import Link from "next/link";
import type { Draft } from "@/db/schema";

const STATUS_STYLE: Record<Draft["status"], string> = {
  draft: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  approved: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  posted: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  archived: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-500",
};
const STATUS_LABEL: Record<Draft["status"], string> = {
  draft: "Draft",
  approved: "Chosen",
  posted: "Posted",
  archived: "Archived",
};

export function DraftList({ profileId, drafts }: { profileId: string; drafts: Draft[] }) {
  if (drafts.length === 0) {
    return <p className="text-sm text-zinc-500">No drafts yet.</p>;
  }
  return (
    <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {drafts.map((d) => (
        <li key={d.id}>
          <Link
            href={`/profiles/${profileId}/drafts/${d.id}`}
            className="flex items-start justify-between gap-4 p-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
          >
            <span className="line-clamp-2 text-sm">{d.finalText ?? d.brainDump}</span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[d.status]}`}>
                {STATUS_LABEL[d.status]}
              </span>
              <span className="text-xs text-zinc-500">
                {d.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
