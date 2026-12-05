import React from "react";

interface PageHeaderProps {
  title: string;
  description: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, actions }) => (
  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-[var(--vg-border)]">
    <div className="min-w-0">
      <h1 className="text-[20px] leading-[26px] font-semibold tracking-tight text-[var(--vg-text)]">{title}</h1>
      <p className="text-[13px] leading-[18px] text-[var(--vg-text-muted)] mt-0.5">{description}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);
