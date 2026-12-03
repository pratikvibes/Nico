import { useEffect, useState } from "react";

interface UnreadDividerProps {
  count: number;
}

export const UnreadDivider = ({ count }: UnreadDividerProps) => {
  if (count <= 0) return null;
  return (
    <div className="flex items-center gap-3 my-4 px-2" aria-label={`${count} unread messages`}>
      <div className="flex-1 h-px bg-primary/40" />
      <span className="text-[11px] font-semibold uppercase tracking-wider text-primary px-2.5 py-1 rounded-full bg-primary/10 border border-primary/30">
        {count} unread message{count === 1 ? "" : "s"}
      </span>
      <div className="flex-1 h-px bg-primary/40" />
    </div>
  );
};
