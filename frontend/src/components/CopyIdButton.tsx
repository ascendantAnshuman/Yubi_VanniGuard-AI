import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

export const CopyIdButton: React.FC<{ value: string; label?: string }> = ({ value, label = "Copy ID" }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? "Copied" : `${label} (${value})`}
      aria-label={label}
      className="inline-flex items-center justify-center p-1 rounded-control text-[var(--vg-text-subtle)] hover:text-[var(--vg-text)] hover:bg-[var(--vg-surface-muted)] transition-colors"
    >
      {copied ? <Check className="h-3 w-3 text-[#15803D] dark:text-[#4ADE80]" /> : <Copy className="h-3 w-3" />}
    </button>
  );
};
