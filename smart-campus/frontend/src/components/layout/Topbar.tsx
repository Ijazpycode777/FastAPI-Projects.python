import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LogOut, Menu, Bell, KeyRound } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useUnseenNotices } from "@/hooks/useUnseenNotices";
import { initials } from "@/lib/utils";
import { ChangePasswordModal } from "@/features/authentication/ChangePasswordModal";

interface TopbarProps {
  onOpenMenu: () => void;
}

/** Capitalize each path segment for a polished breadcrumb title. */
function pageTitle(pathname: string): string {
  if (pathname === "/" ) return "Dashboard";
  const segs = pathname.split("/").filter(Boolean);
  return segs.map((s) => s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())).join("  /  ");
}

/** Sticky application header — breadcrumb + notices bell + account.
 *
 * The bell opens the Notices view and is the sole entry point to it (the
 * sidebar link was removed). The red dot appears only while there is at least
 * one ongoing notice the current user has not yet seen, and clears the instant
 * the bell is clicked (or the notices view is opened).
 *
 * The key icon (admin only, next to Log out) opens the change-password modal.
 * Students/teachers never see it — their passwords are managed by an admin via
 * the account edit form's "Account password" field. */
export function Topbar({ onOpenMenu }: TopbarProps) {
  const { profile, logout } = useAuth();
  const { hasUnseen, markAllSeen } = useUnseenNotices();
  const location = useLocation();
  const navigate = useNavigate();
  const [pwOpen, setPwOpen] = useState(false);
  const isAdmin = profile?.user.role === "admin";

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const handleBellClick = () => {
    // Mark current notices seen first so the dot clears immediately, then open
    // the notices view.
    markAllSeen();
    navigate("/notices");
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-border bg-white/85 backdrop-blur-md px-4 lg:px-8">
      <button className="lg:hidden text-ink hover:text-indigo" onClick={onOpenMenu} aria-label="Open menu">
        <Menu size={22} />
      </button>
      <h2 className="text-[15px] font-semibold text-ink truncate">{pageTitle(location.pathname)}</h2>
      <div className="ml-auto flex items-center gap-3">
        <button
          onClick={handleBellClick}
          className="relative grid h-9 w-9 place-items-center rounded-xl text-slate-muted hover:text-indigo hover:bg-indigo/10 transition-colors"
          aria-label={hasUnseen ? "View notices — new" : "View notices"}
          title="Notices"
        >
          <Bell size={20} />
          {hasUnseen && (
            <>
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose ring-2 ring-white" />
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose animate-pulseRing" />
            </>
          )}
        </button>
        <div className="flex items-center gap-2.5 pl-1">
          <div className="h-9 w-9 rounded-full grid place-items-center text-xs font-bold text-white bg-gradient-to-br from-indigo to-violet ring-2 ring-white shadow-glow">
            {profile ? initials(profile.user.full_name) : "?"}
          </div>
          <div className="hidden sm:block leading-tight">
            <p className="text-[13px] font-semibold text-ink">{profile?.user.full_name}</p>
            <p className="text-[11px] text-slate-muted truncate max-w-[180px]">{profile?.user.email}</p>
          </div>
          {isAdmin && (
            <button onClick={() => setPwOpen(true)} className="btn-ghost !px-2" aria-label="Change password" title="Change password">
              <KeyRound size={18} />
            </button>
          )}
          <button onClick={handleLogout} className="btn-ghost !px-2" aria-label="Log out" title="Log out">
            <LogOut size={18} />
          </button>
        </div>
      </div>
      {isAdmin && <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />}
    </header>
  );
}
