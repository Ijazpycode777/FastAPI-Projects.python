import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { KeyRound, Eye, EyeOff } from "lucide-react";
import { Modal } from "@/components/common";
import { Field, TextInput } from "@/components/forms";
import { http, ApiError } from "@/lib/api";
import { useToast } from "@/hooks/useToast";

const schema = z.object({
  current_password: z.string().min(1, "Current password is required."),
  new_password: z
    .string()
    .min(10, "At least 10 characters.")
    .max(128, "At most 128 characters."),
});
type FormValues = z.infer<typeof schema>;

/** Modal for an administrator to change their own password. Opened by the key
 *  icon in the Topbar (next to Log out). Students/teachers never see this —
 *  their passwords are managed by an admin via the account edit form's
 *  "Account password" field. */
export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { current_password: "", new_password: "" },
  });

  const close = () => {
    reset({ current_password: "", new_password: "" });
    setShowCurrent(false);
    setShowNew(false);
    onClose();
  };

  const onSubmit = async (v: FormValues) => {
    setSubmitting(true);
    try {
      await http.post("/auth/password", { current_password: v.current_password, new_password: v.new_password });
      toast.success("Password changed");
      close();
    } catch (e) {
      const err = e as ApiError;
      toast.error("Could not change password", err.message ?? "Action failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Change password"
      footer={<>
        <button type="button" onClick={close} className="btn-secondary">Cancel</button>
        <button type="button" onClick={handleSubmit(onSubmit)} disabled={submitting} className="btn-primary">
          <KeyRound size={16} /> {submitting ? "Saving…" : "Change password"}
        </button>
      </>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <p className="text-sm text-slate-muted">
          Choose a new password for your administrator account (minimum 10 characters,
          with upper/lower/digit/symbol). Other active sessions for your account are revoked.
        </p>
        <Field label="Current password" required error={errors.current_password?.message}>
          <div className="relative">
            <TextInput type={showCurrent ? "text" : "password"} autoComplete="current-password" {...register("current_password")} />
            <button type="button" onClick={() => setShowCurrent((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-muted hover:text-ink">
              {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </Field>
        <Field label="New password" required error={errors.new_password?.message} hint="Min 10 characters, with upper/lower/digit/symbol.">
          <div className="relative">
            <TextInput type={showNew ? "text" : "password"} autoComplete="new-password" {...register("new_password")} />
            <button type="button" onClick={() => setShowNew((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-muted hover:text-ink">
              {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </Field>
      </form>
    </Modal>
  );
}
