import { useNavigate } from "react-router-dom";
import { BarChart3, FileSpreadsheet, FileText, ArrowRight } from "lucide-react";
import { PageHeader, Card, CardHeader } from "@/components/common";
import { API_BASE } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

interface ReportEntry {
  label: string;
  description: string;
  icon: typeof FileText;
  tone: string;
  // "export" = a direct, parameter-free file download.
  // "link"   = opens the page where the per-item export lives (fee statement per
  //            invoice on /fees, attendance per class on /classes), so the admin
  //            picks the target record before exporting.
  kind: "export" | "link";
  href?: string;
  to?: string;
}

export function ReportsPage() {
  const { profile } = useAuth();
  const role = profile?.user.role;
  const navigate = useNavigate();

  const adminReports: ReportEntry[] = [
    { label: "Student enrolment (Excel)", description: "All students with program, class and status — exported live.", icon: FileSpreadsheet, tone: "text-teal", kind: "export", href: `${API_BASE}/reports/students.xlsx` },
    { label: "Fee statement (PDF)", description: "Open an invoice and click PDF to export that student's fee statement with outstanding balance.", icon: FileText, tone: "text-indigo", kind: "link", to: "/fees" },
  ];
  const teacherReports: ReportEntry[] = [
    { label: "Class attendance (Excel)", description: "Open a class roster and click Export to download attendance percentage per student.", icon: FileSpreadsheet, tone: "text-teal", kind: "link", to: "/classes" },
  ];

  const reports = role === "admin" ? [...adminReports, ...teacherReports] : teacherReports;

  return (
    <div>
      <PageHeader title="Reports & Exports" description="Generate Excel and PDF exports from live, authorized database records." />
      <div className="grid sm:grid-cols-2 gap-4">
        {reports.map((r) => (
          <Card key={r.label} className="p-5 flex items-start gap-4">
            <div className={`h-11 w-11 rounded-lg bg-slate-bg grid place-items-center ${r.tone} shrink-0`}><r.icon size={20} /></div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{r.label}</p>
              <p className="text-sm text-slate-muted mt-0.5">{r.description}</p>
            </div>
            {r.kind === "export" ? (
              <a href={r.href} target="_blank" rel="noreferrer" className="btn-secondary !py-1.5 shrink-0">Export</a>
            ) : (
              <button onClick={() => navigate(r.to!)} className="btn-secondary !py-1.5 shrink-0"><ArrowRight size={16} /> Open</button>
            )}
          </Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader title="About exports" />
        <div className="p-5 text-sm text-slate-muted space-y-2">
          <p className="flex items-start gap-2"><BarChart3 size={16} className="text-indigo mt-0.5 shrink-0" /> Every export is generated on demand from the live database — values shown reflect the current authorized records for your role.</p>
          <p>Receipts and result sheets are also available directly from the relevant invoice or examination page.</p>
        </div>
      </Card>
    </div>
  );
}
