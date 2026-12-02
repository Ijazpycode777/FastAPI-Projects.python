/**
 * Academic Settings (admin-only).
 *
 * Wires the three previously-unwired academic create hooks — useCreateSession,
 * useCreateProgram, useCreateSubject — so an administrator can extend the
 * academic structure (new session/year, new program, new subject) directly from
 * the UI instead of only viewing the seeded structure. Classes + sections
 * remain manageable via the Classes Distribution page; read-only lists of all
 * five are visible there.
 *
 * Each section is a list + a modal create form. Backend enforces admin on every
 * POST; the client guard is defence-in-depth.
 */
import { useState } from "react";
import { Plus, CalendarRange, BookCopy, FlaskConical, CheckCircle2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, Card, CardHeader, EmptyState, Skeleton, Modal, Badge } from "@/components/common";
import { Field, TextInput, Select, Textarea } from "@/components/forms";
import { http, ApiError } from "@/lib/api";
import { useToast } from "@/hooks/useToast";
import {
  useSessions, usePrograms, useAllSubjects,
  useCreateSession, useCreateProgram, useCreateSubject,
} from "@/features/academicQueries";
import type { AcademicSession, Program, Subject } from "@/types";

export function AcademicSettingsPage() {
  return (
    <div>
      <PageHeader
        title="Academic Settings"
        description="Manage academic sessions, programs and subjects. Changes take effect immediately across the campus."
      />
      <div className="space-y-6">
        <SessionsSection />
        <ProgramsSection />
        <SubjectsSection />
      </div>
    </div>
  );
}

// ---------------- Sessions ----------------
function SessionsSection() {
  const { data: sessions, isLoading } = useSessions();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Academic Sessions"
        subtitle="The academic years that scope enrolment, fees, exams and attendance."
        action={
          <button className="btn-primary !py-1.5 !px-3 text-sm" onClick={() => setOpen(true)}>
            <Plus size={15} className="mr-1.5 inline" /> New session
          </button>
        }
      />
      <div className="p-5">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : !sessions?.length ? (
          <EmptyState icon={CalendarRange} title="No sessions yet" description="Create the first academic session to begin." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-muted border-b border-slate-hairline">
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Start</th>
                  <th className="py-2 pr-4 font-semibold">End</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s: AcademicSession) => (
                  <tr key={s.id} className="border-b border-slate-hairline/60 last:border-0">
                    <td className="py-2.5 pr-4 font-medium text-ink">{s.name}</td>
                    <td className="py-2.5 pr-4 text-slate-muted">{s.start_date}</td>
                    <td className="py-2.5 pr-4 text-slate-muted">{s.end_date}</td>
                    <td className="py-2.5">
                      {s.is_active ? <Badge status="success">Active</Badge> : <Badge>Inactive</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <SessionFormModal open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}

function SessionFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateSession();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isActive, setIsActive] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !startDate || !endDate) {
      toast.error("Missing fields", "Name, start date and end date are required.");
      return;
    }
    if (endDate <= startDate) {
      toast.error("Invalid dates", "End date must be after the start date.");
      return;
    }
    try {
      await create.mutateAsync({ name, start_date: startDate, end_date: endDate, is_active: isActive });
      toast.success("Session created", name);
      setName(""); setStartDate(""); setEndDate(""); setIsActive(false);
      onClose();
    } catch (err) {
      toast.error("Could not create session", (err as ApiError).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New academic session"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={create.isPending}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create session"}
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Session name" required hint="e.g. 2025-2026">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="2025-2026" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start date" required>
            <TextInput type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="End date" required>
            <TextInput type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 rounded border-slate-border" />
          Mark as the active session
        </label>
      </form>
    </Modal>
  );
}

// ---------------- Programs ----------------
function ProgramsSection() {
  const { data: programs, isLoading } = usePrograms();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Programs"
        subtitle="Degree / diploma programs that group classes and subjects."
        action={
          <button className="btn-primary !py-1.5 !px-3 text-sm" onClick={() => setOpen(true)}>
            <Plus size={15} className="mr-1.5 inline" /> New program
          </button>
        }
      />
      <div className="p-5">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : !programs?.length ? (
          <EmptyState icon={BookCopy} title="No programs yet" description="Add a program to group classes and subjects." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-muted border-b border-slate-hairline">
                  <th className="py-2 pr-4 font-semibold">Code</th>
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 font-semibold">Description</th>
                </tr>
              </thead>
              <tbody>
                {programs.map((p: Program) => (
                  <tr key={p.id} className="border-b border-slate-hairline/60 last:border-0">
                    <td className="py-2.5 pr-4 font-mono text-xs text-indigo">{p.code}</td>
                    <td className="py-2.5 pr-4 font-medium text-ink">{p.name}</td>
                    <td className="py-2.5 text-slate-muted">{p.description || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ProgramFormModal open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}

function ProgramFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateProgram();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code || !name) {
      toast.error("Missing fields", "Code and name are required.");
      return;
    }
    try {
      await create.mutateAsync({ code, name, description: description || null });
      toast.success("Program created", name);
      setCode(""); setName(""); setDescription("");
      onClose();
    } catch (err) {
      toast.error("Could not create program", (err as ApiError).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New program"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={create.isPending}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create program"}
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Code" required hint="Short unique code, e.g. BCA">
          <TextInput value={code} onChange={(e) => setCode(e.target.value)} placeholder="BCA" />
        </Field>
        <Field label="Name" required>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Bachelor of Computer Applications" />
        </Field>
        <Field label="Description" hint="Optional">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Brief program description" />
        </Field>
      </form>
    </Modal>
  );
}

// ---------------- Subjects ----------------
function SubjectsSection() {
  const { data: subjects, isLoading } = useAllSubjects();
  const { data: programs } = usePrograms();
  const programName = (id: string) => programs?.find((p) => p.id === id)?.name ?? "—";
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Subjects"
        subtitle="Course subjects offered under each program, with theory/practical marks."
        action={
          <button className="btn-primary !py-1.5 !px-3 text-sm" onClick={() => setOpen(true)}>
            <Plus size={15} className="mr-1.5 inline" /> New subject
          </button>
        }
      />
      <div className="p-5">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : !subjects?.length ? (
          <EmptyState icon={FlaskConical} title="No subjects yet" description="Add a subject to a program." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-muted border-b border-slate-hairline">
                  <th className="py-2 pr-4 font-semibold">Code</th>
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Program</th>
                  <th className="py-2 font-semibold">Marks (Th / Pr)</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((s: Subject) => (
                  <tr key={s.id} className="border-b border-slate-hairline/60 last:border-0">
                    <td className="py-2.5 pr-4 font-mono text-xs text-indigo">{s.code}</td>
                    <td className="py-2.5 pr-4 font-medium text-ink">{s.name}</td>
                    <td className="py-2.5 pr-4 text-slate-muted">{programName(s.program_id)}</td>
                    <td className="py-2.5 text-slate-muted">{s.theory_marks} / {s.practical_marks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <SubjectFormModal open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}

function SubjectFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateSubject();
  const { data: programs } = usePrograms();
  const [programId, setProgramId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [theory, setTheory] = useState("100");
  const [practical, setPractical] = useState("0");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!programId || !code || !name) {
      toast.error("Missing fields", "Program, code and name are required.");
      return;
    }
    try {
      await create.mutateAsync({
        program_id: programId, code, name,
        theory_marks: Number(theory) || 0, practical_marks: Number(practical) || 0,
      });
      toast.success("Subject created", name);
      setProgramId(""); setCode(""); setName(""); setTheory("100"); setPractical("0");
      onClose();
    } catch (err) {
      toast.error("Could not create subject", (err as ApiError).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New subject"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={create.isPending}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create subject"}
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Program" required>
          <Select value={programId} onChange={(e) => setProgramId(e.target.value)}>
            <option value="">Select a program…</option>
            {programs?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Code" required hint="Unique within the program">
          <TextInput value={code} onChange={(e) => setCode(e.target.value)} placeholder="CS101" />
        </Field>
        <Field label="Name" required>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Data Structures" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Theory marks">
            <TextInput type="number" min={0} value={theory} onChange={(e) => setTheory(e.target.value)} />
          </Field>
          <Field label="Practical marks">
            <TextInput type="number" min={0} value={practical} onChange={(e) => setPractical(e.target.value)} />
          </Field>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-slate-muted">
          <CheckCircle2 size={13} className="text-teal" /> Total marks = theory + practical, used in grading.
        </p>
      </form>
    </Modal>
  );
}
