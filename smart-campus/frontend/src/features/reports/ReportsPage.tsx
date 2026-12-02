/**
 * Reports & Exports (admin + teacher).
 *
 * Two parts:
 *   1. Analytics — fee-collection summary + monthly collection trend (admin
 *      only) and an 8-week attendance trend (admin: all; teacher: own marked
 *      records). Sourced from GET /reports/analytics, which is staff-only and
 *      role-scoped on the backend.
 *   2. Exports — the existing Excel/PDF download launcher.
 */
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileSpreadsheet, FileText, ArrowRight, Wallet, TrendingUp, CalendarCheck, Receipt } from "lucide-react";
import { PageHeader, Card, CardHeader, StatCard, Skeleton, EmptyState } from "@/components/common";
import { TrendLineChart, ProgressRing } from "@/components/charts";
import { API_BASE, http } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import type { ReportAnalytics } from "@/types";

interface ReportEntry {
  label: string;
  description: string;
  icon: typeof FileText;
  tone: string;
  kind: "export" | "link";
  href?: string;
  to?: string;
}

const fmt = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n);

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
      <PageHeader title="Reports & Exports" description="Live analytics and Excel/PDF exports from authorized database records." />

      <AnalyticsSection />

      <h2 className="mt-8 mb-3 text-sm font-semibold uppercase tracking-wider text-slate-muted">Exports</h2>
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

function AnalyticsSection() {
  const { profile } = useAuth();
  const role = profile?.user.role;
  const { data, isLoading } = useQuery({
    queryKey: ["report-analytics"],
    queryFn: () => http.get<ReportAnalytics>("/reports/analytics"),
  });

  if (isLoading) {
    return <Card className="p-5"><Skeleton className="h-48 w-full" /></Card>;
  }
  if (!data) return null;

  const fee = data.fee_summary;
  const attTrend = data.attendance_trend;
  const feeTrend = data.fee_trend;

  return (
    <div className="space-y-5">
      {/* Fee collection (admin only) */}
      {role === "admin" && fee && (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <Card>
            <CardHeader title="Fee collection" subtitle="Across all invoices in the active session" />
            <div className="p-5 flex flex-col sm:flex-row items-center gap-6">
              <ProgressRing value={fee.collection_rate} size={150} label="Collection rate" centerValue={`${fee.collection_rate}%`} />
              <div className="grid grid-cols-2 gap-3 flex-1 w-full">
                <StatCard label="Collected" value={fmt(fee.collected)} tone="success" icon={Wallet} />
                <StatCard label="Outstanding" value={fmt(fee.outstanding)} tone="danger" icon={Receipt} />
                <StatCard label="Invoiced" value={fmt(fee.total_invoice_amount)} tone="primary" icon={FileText} />
                <StatCard label="Payments" value={fee.payment_count} tone="neutral" icon={TrendingUp} />
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Monthly collection trend" subtitle="Total amount collected per month" />
            <div className="p-5">
              {feeTrend.length ? (
                <TrendLineChart data={feeTrend} height={220} />
              ) : (
                <EmptyState icon={TrendingUp} title="No payments yet" description="Monthly collection will appear here once payments are recorded." />
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Attendance trend (admin + teacher) */}
      <Card>
        <CardHeader
          title="Attendance trend"
          subtitle={role === "admin" ? "Campus-wide weekly attendance % (last 8 weeks)" : "Your marked attendance % by week (last 8 weeks)"}
        />
        <div className="p-5">
          {attTrend.length ? (
            <TrendLineChart data={attTrend.map((p) => ({ label: p.label, value: p.percentage }))} color="#18A879" height={240} />
          ) : (
            <EmptyState icon={CalendarCheck} title="No attendance in this window" description="Weekly attendance will appear here once records are marked." />
          )}
        </div>
      </Card>
    </div>
  );
}
