export interface User {
  id: string;
  email: string;
  role: "admin" | "teacher" | "student";
  full_name: string;
  phone?: string | null;
  is_active: boolean;
  must_reset_password: boolean;
  last_login_at?: string | null;
}

export interface Profile {
  user: User;
  teacher?: { id: string; employee_id: string; department_id: string; department_name?: string | null; subject: string } | null;
  student?: { id: string; admission_number: string } | null;
}

export interface Page<T> {
  items: T[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
}

export interface StatCard {
  label: string;
  value: number | string;
  hint?: string;
  tone?: string;
}

export interface SeriesPoint { label: string; value: number; }
export interface DistributionPoint { label: string; value: number; color?: string; }

export interface Student {
  id: string; user_id: string; admission_number: string; full_name: string; email: string;
  phone?: string | null; date_of_birth?: string | null; gender?: string | null;
  admission_date: string; account_status: string;
  current_program_id?: string | null; current_class_id?: string | null;
  current_section_id?: string | null; current_session_id?: string | null;
  current_roll_number?: number | null;
  // Resolved placement names (returned by the detail endpoint), used to
  // prefill the free-text placement fields on the edit form.
  program_name?: string | null; class_name?: string | null;
  section_name?: string | null; session_name?: string | null;
}

export interface BoardRecord {
  id: string; student_id: string; level: string; board: string; examination_year: number;
  total_marks: number; obtained_marks: number; grade?: string | null; percentage: number;
}

export interface Enrolment {
  id: string; student_id: string; academic_session_id: string; program_id: string;
  class_id: string; section_id: string; roll_number: number; is_active: boolean;
}

export interface Teacher {
  id: string; user_id: string; employee_id: string; full_name: string; email: string;
  phone?: string | null; department_id: string; department_name?: string | null;
  subject: string; designation: string;
  joining_date: string; employment_status: string;
}

export interface AcademicSession { id: string; name: string; start_date: string; end_date: string; is_active: boolean; }
export interface Program { id: string; code: string; name: string; description?: string | null; }
export interface ClassLevel { id: string; program_id: string; name: string; year: number; }
export interface Section { id: string; class_level_id: string; name: string; capacity: number; }
export interface Subject { id: string; program_id: string; code: string; name: string; theory_marks: number; practical_marks: number; }
export interface Department { id: string; name: string; }

/** Audit log entry (admin-visible activity trail). Mirrors AuditLogOut. */
export interface AuditLog {
  id: string; actor_id: string | null; actor_role: string | null;
  action: string; resource_type: string; resource_id: string | null;
  before: string | null; after: string | null;
  ip_address: string | null; user_agent: string | null; created_at: string;
}

/** Paginated envelope returned by list endpoints (mirrors backend Page<T>). */
export interface Pagination { page: number; page_size: number; total: number; total_pages: number; }
export interface Page<T> { items: T[]; pagination: Pagination; }

/** Reports analytics (GET /reports/analytics). fee_summary is admin-only. */
export interface FeeSummary {
  total_invoice_amount: number; collected: number; outstanding: number;
  collection_rate: number; invoice_count: number; payment_count: number;
}
export interface TrendPoint { label: string; value: number; }
export interface AttendanceTrendPoint { label: string; percentage: number; present: number; total: number; }
export interface ReportAnalytics {
  fee_summary: FeeSummary | null;
  fee_trend: TrendPoint[];
  attendance_trend: AttendanceTrendPoint[];
}

/** Aggregated class view for the Classes Distribution admin page. */
export interface SubjectBrief { id: string; code: string; name: string; }
export interface SectionBrief { id: string; name: string; capacity: number; enrolled: number; }
export interface ClassDistribution {
  id: string; program_id: string; program_name: string; program_code: string;
  name: string; year: number; enrolled: number;
  sections: SectionBrief[]; subjects: SubjectBrief[];
}

export interface TimetableEntry {
  id: string; day_of_week: string; start_time: string; end_time: string;
  subject_id: string; teacher_id: string; class_id: string; section_id?: string | null;
  is_cancelled: boolean;
  subject_name?: string; teacher_name?: string;
}

/** Live, timetable-based status shown on a class roster. "present" means the
 * student's class/section is in a scheduled lecture right now (server time,
 * college timezone) — it is NOT attendance. */
export type LiveStatus = "present" | "off";

export interface ClassRosterStudent {
  id: string; full_name: string; admission_number: string; roll_number: number;
  section_name?: string | null; session_name?: string | null;
  live_status: LiveStatus;
}

export interface ClassRosterLecture {
  start_time: string; end_time: string; // "HH:MM"
  section_id?: string | null; section_name?: string | null; subject_name?: string | null;
}

export interface ClassRoster {
  class_id: string; class_name: string; program_name?: string | null; year: number;
  students: ClassRosterStudent[];
  lectures_today: ClassRosterLecture[];
  server_now: string; // ISO 8601 in the college timezone (seconds precision)
  timezone: string;
}

export interface AttendanceRecord {
  id: string; student_id: string; status: "present" | "absent" | "late" | "excused";
  attendance_date: string; subject_id: string; class_id: string; section_id?: string | null;
  is_finalized: boolean; note?: string | null;
  // Resolved on read (joined from Subject) — shown instead of a raw UUID.
  subject_name?: string | null;
}
export interface AttendanceSummary {
  student_id: string; present: number; absent: number; late: number; excused: number;
  total_eligible: number; percentage: number;
}

/** Present / Absent / Leave donut data (spec Part 8.2). */
export interface AttendanceBreakdown {
  student_id: string; present: number; absent: number; leave: number;
  total_scheduled: number; percentage: number;
}

export interface Leave {
  id: string; person_type: "student" | "teacher";
  student_id?: string | null; teacher_id?: string | null;
  start_date: string; end_date: string; reason: string;
  status: string; approved_by?: string | null; created_at: string;
}

export interface Examination {
  id: string; name: string; exam_type: string; academic_session_id: string; program_id: string;
  class_id: string; section_id?: string | null; subject_id: string; max_marks: number;
  passing_marks: number; exam_date: string; status: "draft" | "published" | "finalized";
  grading_policy_id?: string | null;
}
export interface StudentMark {
  id: string; examination_id: string; student_id: string; subject_id: string;
  // Resolved on read (joined from Subject) — shown instead of a raw UUID.
  subject_name?: string | null;
  marks_obtained: number; is_absent: boolean; grade?: string | null; percentage?: number | null;
  is_pass?: boolean | null; status: string;
}

export interface FeeStructure { id: string; name: string; amount: number; frequency: string; is_active: boolean; }
export interface FeeInvoice {
  id: string; invoice_number: string; student_id: string; amount: number;
  // Resolved on read (joined from Student) — shown instead of a raw UUID.
  student_name?: string | null;
  issued_date: string; due_date: string; status: string;
}
export interface InvoiceDetail extends FeeInvoice {
  paid_amount: number; outstanding: number; payments: Payment[];
}
export interface Payment {
  id: string; invoice_id: string; student_id: string; amount: number;
  paid_at: string; method: string; reference?: string | null; receipt_number: string;
}

export interface StudyMaterial {
  id: string; title: string; description?: string | null; subject_id: string; class_id: string;
  section_id?: string | null; file_name: string; file_size: number; content_type: string;
  created_at: string; is_active: boolean;
  /** Whether the file bytes are actually retrievable right now. False when the
   *  DB row exists but the bytes are missing (orphaned upload) — the download
   *  would 404, so the UI must show "file missing" instead of a live button. */
  file_available: boolean;
}

export interface Notice {
  id: string; title: string; content: string; published_at: string;
  target_audience: string; is_pinned: boolean; expires_at?: string | null;
}

export interface Notification {
  id: string; type: string; title: string; body?: string | null;
  read_at?: string | null; created_at: string;
}
