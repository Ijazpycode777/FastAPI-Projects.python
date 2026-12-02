import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Users, FilterX, Trash2 } from "lucide-react";
import { PageHeader, Badge, Pagination, EmptyState, ErrorState } from "@/components/common";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { Select } from "@/components/forms";
import { useDebounce } from "@/hooks/useDebounce";
import { http, ApiError } from "@/lib/api";
import { useToast } from "@/hooks/useToast";
import { useStudents } from "./queries";
import type { Student, AcademicSession, ClassLevel, Section } from "@/types";

const STATUS_OPTS = ["active", "inactive", "graduated", "left", "suspended"];

export function StudentListPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [status, setStatus] = useState("");
  const [sortKey, setSortKey] = useState("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(q, 300);

  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => http.get<AcademicSession[]>("/sessions") });
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => http.get<ClassLevel[]>("/classes") });
  const sections = useQuery({ queryKey: ["sections"], queryFn: () => http.get<Section[]>("/sections") });

  const classSections = useMemo(() => (sections.data ?? []).filter((s) => s.class_level_id === classId), [sections.data, classId]);
  const nameOf = (list: { id: string; name: string }[] | undefined, id?: string | null) =>
    (id && list?.find((x) => x.id === id)?.name) ?? "—";

  const params = {
    q: debounced || undefined, session_id: sessionId || undefined,
    class_id: classId || undefined, section_id: sectionId || undefined, status: status || undefined,
    sort: sortKey, order: sortDir, page, page_size: 20,
  };
  const { data, isLoading, isError, refetch } = useStudents(params);

  const toast = useToast();
  const qc = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: (id: string) => http.del(`/students/${id}`),
    onSuccess: () => { toast.success("Student deleted"); qc.invalidateQueries({ queryKey: ["students"] }); },
    onError: (e: unknown) => {
      // 409 means the student has fee invoices/payments (RESTRICT FKs) — the
      // backend message tells the admin exactly what to resolve first.
      const msg = e instanceof ApiError ? e.message : "Could not delete student.";
      toast.error("Cannot delete student", msg);
    },
  });

  const onDelete = (s: Student) => {
    if (!confirm(`Permanently delete "${s.full_name}"? This removes the student and their login account. This cannot be undone.`)) return;
    deleteMutation.mutate(s.id);
  };

  const hasFilters = !!(sessionId || classId || sectionId || status || q);
  const clearFilters = () => { setQ(""); setSessionId(""); setClassId(""); setSectionId(""); setStatus(""); setPage(1); };

  const onSort = (key: string) => {
    // The Roll column's data key is "current_roll_number" (see columns below);
    // map it to the backend sort value "roll".
    const backendKey = key === "current_roll_number" ? "roll" : key === "full_name" ? "full_name" : "created_at";
    if (sortKey === backendKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(backendKey); setSortDir("asc"); }
  };

  const columns: Column<Student>[] = [
    { key: "current_roll_number", header: "Roll", sortable: true, render: (s) => <span className="font-semibold text-ink">{s.current_roll_number ?? "—"}</span> },
    { key: "full_name", header: "Name", sortable: true, render: (s) => (
      <div className="min-w-0">
        <p className="font-medium text-ink truncate">{s.full_name}</p>
        <p className="text-[11px] text-slate-muted truncate">{s.admission_number}</p>
      </div>
    ) },
    { key: "current_session_id", header: "Session", render: (s) => <span className="text-slate-muted">{nameOf(sessions.data, s.current_session_id)}</span> },
    { key: "current_class_id", header: "Class", render: (s) => <span className="text-slate-muted">{nameOf(classes.data, s.current_class_id)}</span> },
    { key: "current_section_id", header: "Section", render: (s) => <span className="text-slate-muted">{nameOf(sections.data, s.current_section_id)}</span> },
    { key: "account_status", header: "Status", render: (s) => <Badge status={s.account_status}>{s.account_status}</Badge> },
    { key: "actions", header: "", render: (s) => (
      <button type="button" title="Delete student" aria-label={`Delete ${s.full_name}`}
        disabled={deleteMutation.isPending}
        onClick={(e) => { e.stopPropagation(); onDelete(s); }}
        className="btn-ghost !px-1.5 !py-1.5 text-slate-muted hover:text-rose">
        <Trash2 size={15} />
      </button>
    ) },
  ];

  return (
    <div>
      <PageHeader
        title="Student Logs"
        description="Search and inspect student records by roll number, name, session, class and section."
        action={<button onClick={() => navigate("/students/new")} className="btn-primary"><Plus size={16} /> Add Student</button>}
      />

      <div className="card p-4 mb-4 space-y-3">
        <div className="relative max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-muted" />
          <input className="input pl-9" placeholder="Search by roll number, name, admission no. or email…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <Select value={sessionId} onChange={(e) => { setSessionId(e.target.value); setPage(1); }}>
            <option value="">All sessions</option>
            {sessions.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(""); setPage(1); }}>
            <option value="">All classes</option>
            {classes.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={sectionId} onChange={(e) => { setSectionId(e.target.value); setPage(1); }} disabled={!classId}>
            <option value="">{classId ? "All sections" : "Select class"}</option>
            {classSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Any status</option>
            {STATUS_OPTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
        {hasFilters && (
          <button onClick={clearFilters} className="btn-ghost !py-1 !px-2 text-xs self-start"><FilterX size={14} /> Clear filters</button>
        )}
      </div>

      {isError ? <ErrorState message="Failed to load students." onRetry={() => refetch()} /> : (
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(s) => s.id}
          loading={isLoading}
          onRowClick={(s) => navigate(`/students/${s.id}`)}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={onSort}
          emptyState={<EmptyState icon={Users} title="No students found" description="Try adjusting your search or filters." />}
        />
      )}

      <Pagination page={page} totalPages={data?.pagination.total_pages ?? 1} onPage={setPage} />
    </div>
  );
}
