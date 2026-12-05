import React from "react";

const BADGE_CLASSES: Record<string, string> = {
  safe: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] dark:bg-[#052E16] dark:text-[#86EFAC] dark:border-[#14532D]",
  compliant: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] dark:bg-[#052E16] dark:text-[#86EFAC] dark:border-[#14532D]",
  passed: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] dark:bg-[#052E16] dark:text-[#86EFAC] dark:border-[#14532D]",
  resolved: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] dark:bg-[#052E16] dark:text-[#86EFAC] dark:border-[#14532D]",

  low: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  medium: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] dark:bg-[#451A03] dark:text-[#FCD34D] dark:border-[#78350F]",
  under_review: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] dark:bg-[#451A03] dark:text-[#FCD34D] dark:border-[#78350F]",

  high: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA] dark:bg-[#431407] dark:text-[#FDBA74] dark:border-[#7C2D12]",
  critical: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#FCA5A5] dark:border-[#7F1D1D]",
  non_compliant: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#FCA5A5] dark:border-[#7F1D1D]",
  failed: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#FCA5A5] dark:border-[#7F1D1D]",
  open: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#FCA5A5] dark:border-[#7F1D1D]",

  review_required:
    "bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE] dark:bg-[#1E1B4B] dark:text-[#C7D2FE] dark:border-[#3730A3]",

  invalid_input:
    "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  not_executed:
    "bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  duplicate:
    "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

const LABEL_OVERRIDE: Record<string, string> = {
  not_executed: "NOT YET RUN",
};

export const SeverityBadge: React.FC<{ value: string }> = ({ value }) => {
  const key = (value || "unknown").toLowerCase();
  const cls =
    BADGE_CLASSES[key] ||
    "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
  const label = LABEL_OVERRIDE[key] || key.replace(/_/g, " ").toUpperCase();
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 text-[11px] leading-[14px] font-semibold tracking-wide rounded-control border whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
};
