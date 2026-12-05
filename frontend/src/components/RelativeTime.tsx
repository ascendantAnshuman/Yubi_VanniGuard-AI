import React from "react";
import { formatExactTime, formatRelativeTime } from "../utils/format";

export const RelativeTime: React.FC<{ value?: string | null; className?: string }> = ({ value, className = "" }) => {
  const exact = formatExactTime(value);
  const rel = formatRelativeTime(value);
  return (
    <time dateTime={value || undefined} title={exact} className={`tabular-nums ${className}`}>
      {rel}
    </time>
  );
};
