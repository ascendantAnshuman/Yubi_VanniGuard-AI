import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileSearch, Search, SlidersHorizontal, X } from "lucide-react";
import { api } from "../services/api";
import { SeverityBadge } from "./SeverityBadge";
import type { PolicyItem } from "../types/api";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [calls, setCalls] = useState<any[]>([]);
  const [policies, setPolicies] = useState<PolicyItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setLoading(true);
    Promise.all([
      api.listCalls({ page: 1, page_size: 6 }).catch(() => ({ items: [] })),
      api.listPolicies().catch(() => ({ policies: [] })),
    ])
      .then(([cRes, pRes]) => {
        setCalls(cRes.items || []);
        setPolicies(pRes.policies || []);
      })
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      api
        .listCalls({ search: query, page: 1, page_size: 6 })
        .then((res) => setCalls(res.items || []))
        .catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [query, open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedPolicies = policies
    .filter(
      (p) => !q || p.policy_id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
    )
    .slice(0, 5);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette search"
    >
      <div
        className="w-full max-w-xl bg-[var(--vg-surface)] border border-[var(--vg-border)] rounded-card shadow-sm overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--vg-border)]">
          <Search className="h-4 w-4 text-[var(--vg-text-subtle)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to Call ID, Agent ID, or Policy ID (e.g. POL-001)..."
            className="w-full bg-transparent text-[13px] text-[var(--vg-text)] placeholder:text-[var(--vg-text-subtle)] focus:outline-none"
          />
          <button
            onClick={onClose}
            aria-label="Close search"
            className="p-1 rounded-control text-[var(--vg-text-subtle)] hover:text-[var(--vg-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[var(--vg-border)]">
          <div className="p-2">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)]">
              Calls {loading ? "· searching" : ""}
            </div>
            {calls.length === 0 ? (
              <div className="px-2 py-2 text-[12px] text-[var(--vg-text-muted)]">No matching call IDs</div>
            ) : (
              calls.map((c) => (
                <button
                  key={c.call_id}
                  onClick={() => {
                    navigate(`/calls/${encodeURIComponent(c.call_id)}`);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-control text-left hover:bg-[var(--vg-surface-muted)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSearch className="h-3.5 w-3.5 text-[var(--vg-text-subtle)] shrink-0" />
                    <span className="font-mono text-[12px] font-medium truncate">{c.call_id}</span>
                    <span className="text-[12px] text-[var(--vg-text-subtle)] truncate">{c.agent_id}</span>
                  </div>
                  <SeverityBadge value={c.risk_severity} />
                </button>
              ))
            )}
          </div>

          <div className="p-2">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--vg-text-subtle)]">
              Policies
            </div>
            {matchedPolicies.length === 0 ? (
              <div className="px-2 py-2 text-[12px] text-[var(--vg-text-muted)]">No matching policies</div>
            ) : (
              matchedPolicies.map((p) => (
                <button
                  key={p.policy_id}
                  onClick={() => {
                    navigate(`/policies?search=${encodeURIComponent(p.policy_id)}`);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-control text-left hover:bg-[var(--vg-surface-muted)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--vg-text-subtle)] shrink-0" />
                    <span className="font-mono text-[12px] font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                      {p.policy_id}
                    </span>
                    <span className="text-[12px] text-[var(--vg-text)] truncate">{p.name}</span>
                  </div>
                  <SeverityBadge value={p.severity} />
                </button>
              ))
            )}
          </div>
        </div>

        <div className="px-3 py-1.5 bg-[var(--vg-surface-muted)] border-t border-[var(--vg-border)] flex items-center justify-between text-[11px] text-[var(--vg-text-subtle)]">
          <span>Click any item to open</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
};
