import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Users,
  HandCoins,
  CircleDollarSign,
  ChartNoAxesCombined,
  ShieldCheck,
  Settings2,
  Search,
  Bell,
  Menu,
  X,
  ArrowUpRight,
  LogOut,
  CircleHelp,
  LockKeyhole,
  UserRound,
  KeyRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { usePlms } from "@/lib/plms/store";
import { roleNames } from "@/lib/plms/model";
import { logoutFn } from "@/lib/plms/server";
import { toast } from "sonner";
import { BrandLogo } from "./brand";
export type Section =
  | "Dashboard"
  | "Customers"
  | "Loans"
  | "Repayments"
  | "Reports"
  | "Staff & access"
  | "Settings"
  | "Account";
const navigation = [
  { title: "Dashboard", path: "/", icon: LayoutDashboard },
  { title: "Customers", path: "/customers", icon: Users },
  { title: "Loans", path: "/loans", icon: HandCoins },
  { title: "Repayments", path: "/repayments", icon: CircleDollarSign },
  { title: "Reports", path: "/reports", icon: ChartNoAxesCombined },
] satisfies {
  title: Section;
  path: "/" | "/customers" | "/loans" | "/repayments" | "/reports";
  icon: typeof Users;
}[];
export function Shell({ section, children }: { section: Section; children: ReactNode }) {
  const store = usePlms();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [help, setHelp] = useState(false);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    try {
      await logoutFn();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Sign out failed");
      return;
    }
    await navigate({ to: "/auth", replace: true });
  }
  const pending = store.loans.filter((l) => l.status === "Pending").length;
  const overdue = store.loans.filter((l) => l.status === "Overdue").length;
  // An administrator gets the shield; everyone else gets a plain person, so the sidebar says at
  // a glance whether this session can reach Settings and staff accounts.
  const RoleIcon = store.role === "admin" ? ShieldCheck : UserRound;
  const roleLabel = store.role
    ? roleNames[store.role]
    : store.authenticated
      ? "Awaiting access"
      : "Signed out";
  return (
    <div className="app-shell">
      {open && (
        <Button
          variant="ghost"
          className="fixed inset-0 z-30 h-full w-full rounded-none bg-foreground/40"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`sidebar ${open ? "is-open" : ""}`}>
        <div className="brand">
          {/* BrandLogo fills whatever box it is given, so sizing happens here rather than
              fighting the component's own w-full. Stacked, the mark gets most of the
              sidebar's width instead of the 80px it had when it sat beside the text. */}
          <Link
            to="/"
            className="w-full max-w-[170px] shrink-0"
            aria-label="Yorkay78 Holdings Ghana Limited — dashboard"
          >
            <BrandLogo />
          </Link>
          <div className="w-full min-w-0 text-center">
            <p className="flex items-center justify-center gap-1.5 text-[13px] font-semibold leading-tight text-primary-foreground">
              <RoleIcon size={13} className="shrink-0" />
              {roleLabel}
            </p>
            <p className="mt-0.5 truncate text-[10px] leading-tight text-sidebar-foreground">
              {store.email ?? "Not signed in"}
            </p>
          </div>
        </div>
        <p className="sidebar-label">Workspace</p>
        <nav className="sidebar-nav">
          {navigation.map((item) => (
            <Button asChild variant={section === item.title ? "navActive" : "nav"} key={item.title}>
              <Link to={item.path} onClick={() => setOpen(false)}>
                <item.icon size={17} />
                {item.title}
                {item.title === "Loans" && pending > 0 && (
                  <span className="nav-count">{pending}</span>
                )}
              </Link>
            </Button>
          ))}
        </nav>
        {store.role === "admin" && (
          <>
            <p className="sidebar-label">Administration</p>
            <nav className="sidebar-nav">
              <Button asChild variant={section === "Staff & access" ? "navActive" : "nav"}>
                <Link to="/staff">
                  <ShieldCheck size={17} />
                  Staff & access
                </Link>
              </Button>
              <Button asChild variant={section === "Settings" ? "navActive" : "nav"}>
                <Link to="/settings">
                  <Settings2 size={17} />
                  Settings
                </Link>
              </Button>
            </nav>
          </>
        )}
        <div className="mt-auto">
          {store.authenticated && (
            <Button variant="nav" className="w-full text-xs" asChild>
              <Link to="/account">
                <KeyRound size={17} />
                Your account
              </Link>
            </Button>
          )}
          <Button variant="nav" className="w-full text-xs" onClick={() => setHelp(true)}>
            <CircleHelp size={17} />
            Help & support
            <ArrowUpRight className="ml-auto" />
          </Button>
          <div className="mx-3 mt-5 flex items-center gap-3 border-t border-sidebar-foreground/15 pt-5">
            <span className="person-avatar border-sidebar-accent bg-sidebar-accent text-sidebar-accent-foreground">
              <LockKeyhole size={15} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs text-sidebar-accent-foreground">
                {store.email ?? "Not signed in"}
              </p>
              <p className="mt-1 text-[10px]">
                {store.role ? roleNames[store.role] : store.authenticated ? "Awaiting access" : ""}
              </p>
            </div>
            {store.authenticated && (
              <Button
                variant="nav"
                size="icon"
                title="Sign out"
                aria-label="Sign out"
                onClick={signOut}
              >
                <LogOut />
              </Button>
            )}
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </Button>
            <span className="text-xs text-muted-foreground">Workspace</span>
            <span className="text-border">/</span>
            <span className="text-xs font-medium">{section}</span>
          </div>
          <div className="flex items-center gap-5">
            <form
              className="search-box top-search w-52"
              onSubmit={async (e) => {
                e.preventDefault();
                await navigate({ to: "/customers", search: { q: search } });
              }}
            >
              <Search size={14} />
              <input
                aria-label="Search workspace"
                placeholder="Search customers…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </form>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() => setNotifications(true)}
              className="relative text-muted-foreground"
            >
              <Bell size={18} />
              {pending + overdue > 0 && (
                <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-warning" />
              )}
            </Button>
            <div className="h-6 w-px bg-border" />
            {!store.authenticated ? (
              <Button variant="outline" size="sm" asChild>
                <Link to="/auth">
                  <LockKeyhole size={13} />
                  Staff sign in
                </Link>
              </Button>
            ) : (
              <span className="top-account-label text-xs font-medium">
                {store.role ? roleNames[store.role] : "Pending access"}
              </span>
            )}
          </div>
        </header>
        <main className="content entry-animation">
          {store.error && (
            <div role="alert" className="mb-5 bg-danger-soft p-4 text-destructive">
              {store.error}
            </div>
          )}
          {store.authenticated && !store.loading && !store.role && (
            <div className="mb-5 border border-border bg-warning-soft p-4 text-sm">
              Your account is signed in and awaiting a staff role from the administrator.
            </div>
          )}
          {store.loading ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Loading workspace…</p>
          ) : store.authenticated ? (
            children
          ) : (
            <section className="mx-auto max-w-lg rounded-lg border bg-card p-8 text-center">
              <h1 className="text-xl font-semibold">Sign in to your workspace</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Sign in to view customer and loan records.
              </p>
              <Button asChild className="mt-5">
                <Link to="/auth">Staff sign in</Link>
              </Button>
            </section>
          )}
          <footer className="footer flex-col items-center gap-2">
            <div className="flex w-full flex-wrap justify-between gap-2">
              <span>© 2026 Loan Manager. All rights reserved.</span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck size={12} />
                Loan Manager<span className="ml-3">v1.0</span>
              </span>
            </div>
            <span>Powered by Ken IT Solutions</span>
          </footer>
        </main>
      </div>
      <Dialog open={notifications} onOpenChange={setNotifications}>
        <DialogContent>
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription>Portfolio items requiring attention</DialogDescription>
          <Link
            to="/loans"
            onClick={() => setNotifications(false)}
            className="flex justify-between border-b border-border py-4"
          >
            Applications awaiting review <strong>{pending}</strong>
          </Link>
          <Link
            to="/loans"
            onClick={() => setNotifications(false)}
            className="flex justify-between py-4"
          >
            Overdue loans <strong>{overdue}</strong>
          </Link>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogTitle>Loan Manager support</DialogTitle>
          <DialogDescription>Loan Manager</DialogDescription>
          <p className="text-sm text-muted-foreground">
            Contact your company administrator for account access, loan corrections, and financial
            record enquiries.
          </p>
          <Button variant="outline" onClick={() => setHelp(false)}>
            <X />
            Close
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-10px gap-2">{children}</div>
    </div>
  );
}
export function Person({
  name,
  index = 0,
  detail,
}: {
  name: string;
  index?: number;
  detail?: string;
}) {
  return (
    <div className="person">
      <span className={`person-avatar tone-${index % 4}`}>
        {name
          .split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("")}
      </span>
      <div>
        <p className="font-medium">{name}</p>
        {detail && <p className="mt-1 text-[10px] text-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}
export function StatusBadge({ status }: { status: string }) {
  return <span className={`status status-${status.toLowerCase()}`}>{status}</span>;
}
