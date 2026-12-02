import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Upload, Download, Eye, Trash2, FileX2 } from "lucide-react";
import { PageHeader, Card, Badge, EmptyState, ErrorState, Modal } from "@/components/common";
import { Field, TextInput, Textarea, Select } from "@/components/forms";
import { http } from "@/lib/api";
import { useToast } from "@/hooks/useToast";
import { useAuth } from "@/hooks/useAuth";
import { usePrograms, useClasses } from "@/features/academicQueries";
import type { StudyMaterial } from "@/types";
import { formatDateTime, humanSize, fileTypeLabel } from "@/lib/utils";

/** Browsers can render PDF and images inline; Office formats cannot, so they
 *  only get a Download button (preview would just download anyway). */
function isPreviewable(contentType: string): boolean {
  return contentType === "application/pdf" || contentType.startsWith("image/");
}

export function MaterialsPage() {
  const { profile } = useAuth();
  const role = profile?.user.role;
  const canUpload = role === "admin" || role === "teacher";
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ title: "", description: "", program_id: "", class_id: "" });

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["materials"], queryFn: () => http.get<StudyMaterial[]>("/materials") });
  const programs = usePrograms();
  const classes = useClasses(form.program_id);

  const uploadMutation = useMutation({
    mutationFn: () => {
      const file = fileRef.current?.files?.[0];
      if (!file) throw new Error("Choose a file");
      const fd = new FormData();
      fd.append("title", form.title); fd.append("description", form.description);
      fd.append("class_id", form.class_id);
      fd.append("file", file);
      return http.post<StudyMaterial>("/materials", fd);
    },
    onSuccess: () => { toast.success("Material uploaded"); setOpen(false); setForm({ title: "", description: "", program_id: "", class_id: "" }); qc.invalidateQueries({ queryKey: ["materials"] }); },
    onError: (e: unknown) => toast.error("Upload failed", (e as Error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => http.del(`/materials/${id}`),
    onSuccess: () => { toast.success("Material removed"); qc.invalidateQueries({ queryKey: ["materials"] }); },
    onError: (e: unknown) => toast.error("Could not delete material", (e as Error).message),
  });

  const onDelete = (m: StudyMaterial) => {
    if (!confirm(`Delete "${m.title}"? The stored file is removed and the material is hidden from students.`)) return;
    deleteMutation.mutate(m.id);
  };

  // Track which material is mid-download so its button shows "Downloading…"
  // and is disabled until the blob resolves.
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  /** Fetch a material's bytes as a blob via the authenticated API client.
   *  Returns null and surfaces a toast on any non-OK response — this is the
   *  fix for the "file.json" bug: a plain <a href> download would make the
   *  browser save the 404 JSON error body as a .json file. Going through
   *  fetch() lets us detect the failure and tell the user instead. */
  async function fetchMaterialBlob(m: StudyMaterial, kind: "download" | "preview"): Promise<Blob | null> {
    const res = await http.raw(`/materials/${m.id}/${kind}`);
    if (!res.ok) {
      let msg = `File not available (server returned ${res.status}).`;
      try {
        const body = await res.json();
        if (body?.error?.message) msg = body.error.message;
      } catch { /* non-JSON error body — keep the default message */ }
      toast.error("Could not download material", msg);
      return null;
    }
    return await res.blob();
  }

  async function onDownload(m: StudyMaterial) {
    setDownloadingId(m.id);
    try {
      const blob = await fetchMaterialBlob(m, "download");
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = m.file_name || "download";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  }

  async function onPreview(m: StudyMaterial) {
    setDownloadingId(m.id);
    try {
      const blob = await fetchMaterialBlob(m, "preview");
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      // Revoke after a delay so the new tab has time to load the blob URL.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div>
      <PageHeader title="Study Materials" description={canUpload ? "Upload and manage educational resources for your classes." : "Download materials shared for your class."}
        action={canUpload ? <button onClick={() => setOpen(true)} className="btn-primary"><Upload size={16} /> Upload</button> : undefined} />

      {isError ? <ErrorState message="Could not load materials." onRetry={() => refetch()} /> : isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card p-5 h-44 animate-pulse bg-slate-bg/40" />
          ))}
        </div>
      ) : (data?.length ?? 0) === 0 ? <Card><EmptyState icon={BookOpen} title="No materials available" description={canUpload ? "Upload your first study material to share it with your classes." : "Materials shared for your class will appear here."} /></Card> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data?.map((m) => {
            const previewable = isPreviewable(m.content_type);
            return (
              <Card key={m.id} className="p-5 flex flex-col">
                {/* Header: icon + title + filename (both truncated so long names
                    never overflow the card). Delete control for staff sits
                    top-right so it is reachable but unobtrusive. */}
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-lg bg-indigo/10 text-indigo grid place-items-center shrink-0">
                    <BookOpen size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink truncate" title={m.title}>{m.title}</p>
                    <p className="text-xs text-slate-muted mt-0.5 truncate" title={m.file_name}>{m.file_name}</p>
                  </div>
                  {canUpload && (
                    <button onClick={() => onDelete(m)} disabled={deleteMutation.isPending}
                      className="btn-ghost !px-1.5 !py-1.5 text-slate-muted hover:text-rose shrink-0"
                      title="Delete material" aria-label="Delete material">
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                {m.description && <p className="text-sm text-slate-muted mt-3 line-clamp-2">{m.description}</p>}

                {/* Meta: file type + size. When the file bytes are missing
                    (orphaned upload — the DB row exists but file_data is NULL
                    and the storage file is gone) show a "File missing" badge so
                    the user knows the download would fail BEFORE they click it,
                    instead of receiving a downloaded JSON error file. */}
                <div className="flex items-center gap-2 mt-4 flex-wrap">
                  <Badge className="max-w-full min-w-0 truncate">{fileTypeLabel(m.content_type, m.file_name)}</Badge>
                  <span className="text-xs text-slate-muted">{humanSize(m.file_size)}</span>
                  {!m.file_available && (
                    <Badge className="!bg-rose/10 !text-rose inline-flex items-center gap-1">
                      <FileX2 size={12} /> File missing
                    </Badge>
                  )}
                </div>

                {/* Actions pinned to the card bottom. Download/Preview go
                    through fetchMaterialBlob (authenticated fetch + blob URL)
                    so a 404 surfaces as a toast, never as a saved JSON file.
                    Both are disabled when file_available is false; staff can
                    still delete the orphaned row via the trash button above. */}
                <div className="flex items-center gap-2 mt-auto pt-3">
                  {previewable && (
                    <button type="button"
                      disabled={!m.file_available || downloadingId === m.id}
                      onClick={() => onPreview(m)}
                      className="btn-secondary flex-1 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed">
                      <Eye size={15} /> Preview
                    </button>
                  )}
                  <button type="button"
                    disabled={!m.file_available || downloadingId === m.id}
                    onClick={() => onDownload(m)}
                    className="btn-primary flex-1 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed">
                    <Download size={15} /> {downloadingId === m.id ? "Downloading…" : "Download"}
                  </button>
                </div>

                <p className="text-[11px] text-slate-muted mt-3">Uploaded {formatDateTime(m.created_at)}</p>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Upload study material"
        footer={<><button onClick={() => setOpen(false)} className="btn-secondary">Cancel</button><button onClick={() => uploadMutation.mutate()} disabled={uploadMutation.isPending} className="btn-primary">{uploadMutation.isPending ? "Uploading…" : "Upload"}</button></>}>
        <div className="space-y-3">
          <Field label="Title" required><TextInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Description"><Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Program" required><Select value={form.program_id} onChange={(e) => setForm({ ...form, program_id: e.target.value, class_id: "" })}><option value="">Select…</option>{programs.data?.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</Select></Field>
          <Field label="Class" required hint="e.g. Part 1 or Part 2"><Select value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })} disabled={!form.program_id}><option value="">Select…</option>{classes.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="File" required hint="PDF, DOCX, PPTX or images up to 25 MB"><input ref={fileRef} type="file" className="input" /></Field>
        </div>
      </Modal>
    </div>
  );
}
