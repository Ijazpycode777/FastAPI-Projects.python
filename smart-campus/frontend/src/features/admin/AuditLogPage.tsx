/**
 * Audit Log (admin-only).
 *
 * Surfaces the audit_logs table — the who/what/when trail written by every
 * mutating service call (auth.login, student/teacher/academic/leave/grading
 * actions). Read-only, paginated, filterable by action and resource type.
 * Backend enforces admin on GET /audit; the client guard is defence-in-depth.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, Search, Filter } from "lucide-react";
import { PageHeader, Card, CardHeader, EmptyState, Skeleton, Badge, Pagination, ErrorState } from "@/components/common";
import { Field, TextInput } from "@/components/forms";
import { http } from "@/lib/api";
import type { AuditLog, Page } from "@/types";

const PAGE_SIZE = 25;

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function actionTone(action: string): string {
  if (action.endsWith(".create") || action.endsWith(".publish") || action.endsWith(".activate")) return "success";
  if (action.endsWith(".delete") || action.endsWith(".deactivate")) return "danger";
  if (action.endsWith(".update") || action.endsWith(".enter_marks") || action.endsWith(".finalize")) return "warning";
  return "neutral";
}

export function AuditLogPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [resourceType, setResourceType] = useState("");
  // Committed filters: only refetch when the user applies, not on every keystroke.
  const [committed, setCommitted] = useState({ action: "", resourceType: "" });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["audit", page, committed.action, committed.resourceType],
    queryFn: () =>
      http.get<Page<AuditLog>>("/audit", {
        page,
        page_size: PAGE_SIZE,
        action: committed.action || undefined,
        resource_type: committed.resourceType || undefined,
      }),
  });

  function applyFilters() {
    setCommitted({ action: action.trim(), resourceType: resourceType.trim() });
    setPage(1);
  }

  function resetFilters() {
    setAction(""); setResourceType("");
    setCommitted({ action: "", resourceType: "" });
    setPage(1);
  }

  const items = data?.items ?? [];
  const total = data?.pagination.total ?? 0;
  const totalPages = data?.pagination.total_pages ?? 1;

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="A tamper-evident trail of every administrative and academic action across the campus."
      />

      <Card className="mb-5">
        <div className="p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
            <Field label="Action" hint="e.g. student.create">
              <TextInput value={action} onChange={(e) => setAction(e.target.value)} placeholder="student.create" />
            </Field>
            <Field label="Resource type" hint="e.g. student, teacher, user">
              <TextInput value={resourceType} onChange={(e) => setResourceType(e.target.value)} placeholder="student" />
            </Field>
            <button className="btn-primary" onClick={applyFilters}>
              <Search size={15} className="mr-1.5 inline" /> Apply
            </button>
            <button className="btn-secondary" onClick={resetFilters}>
              <Filter size={15} className="mr-1.5 inline" /> Reset
            </button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Activity" subtitle={`${total} record${total === 1 ? "" : "s"}${committed.action || committed.resourceType ? " · filtered" : ""}`} />
        <div className="p-5">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : error ? (
            <ErrorState message={(error as Error).message || "Could not load the audit log."} onRetry={() => refetch()} />
          ) : !items.length ? (
            <EmptyState
              icon={ShieldCheck}
              title="No matching records"
              description={committed.action || committed.resourceType ? "No audit entries match these filters." : "No activity has been recorded yet."}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-slate-muted border-b border-slate-hairline">
                    <th className="py-2 pr-4 font-semibold">When</th>
                    <th className="py-2 pr-4 font-semibold">Actor</th>
                    <th className="py-2 pr-4 font-semibold">Action</th>
                    <th className="py-2 pr-4 font-semibold">Resource</th>
                    <th className="py-2 font-semibold">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((e) => (
                    <tr key={e.id} className="border-b border-slate-hairline/60 last:border-0 align-top">
                      <td className="py-2.5 pr-4 text-slate-muted whitespace-nowrap">{fmtTime(e.created_at)}</td>
                      <td className="py-2.5 pr-4">
                        <span className="font-medium text-ink capitalize">{e.actor_role ?? "system"}</span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge status={actionTone(e.action)}>{e.action}</Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-muted">
                        <span className="text-ink">{e.resource_type}</span>
                        {e.resource_id && <span className="block font-mono text-[11px] text-slate-muted">{e.resource_id.slice(0, 8)}</span>}
                      </td>
                      <td className="py-2.5 text-slate-muted font-mono text-[11px]">{e.ip_address ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} totalPages={totalPages} onPage={setPage} />
        </div>
      </Card>
    </div>
  );
}
