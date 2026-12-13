import {
  Navigate,
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LoginPanel } from "../components/auth/LoginPanel";
import { PublicEventShell } from "../components/events/PublicEventShell";
import { Seo } from "../components/Seo";
import type { AuthUser } from "../types/auth";
import { clearStoredAuth, getStoredUser } from "../utils/auth";
import { isPublicEventDetailPath } from "../utils/public-event-routes";
import { fetchProfile, logout } from "../api/vms";
import { HomePage } from "./HomePage";
import { paths } from "../routes/paths";
import { SiteFooter } from "../components/SiteFooter";
import {
  LayoutDashboard,
  HeartHandshake,
  Users,
  FolderKanban,
  CalendarDays,
  CalendarCheck,
  Shapes,
  UserCircle,
  LogOut,
  Home,
  ChevronRight,
  ChevronLeft,
  Menu,
  X,
  Puzzle,
  Settings,
  MessageSquareText,
} from "lucide-react";

interface SidebarItem {
  to: string;
  label: string;
  helper: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  {
    to: paths.home,
    label: "الرئيسية",
    helper: "الإحصائيات والأخبار",
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: paths.agenda,
    label: "جدولي",
    helper: "مهامك وفعالياتك",
    icon: CalendarCheck,
  },
  {
    to: "/operations/requests",
    label: "مساحة العمل",
    helper: "الطلبات والنماذج والحضور",
    icon: FolderKanban,
  },
  {
    to: paths.community,
    label: "المجتمع",
    helper: "الأعضاء وساعات التطوّع والأوسمة",
    icon: Users,
  },
  {
    to: paths.projects,
    label: "المشاريع",
    helper: "متابعة المبادرات النشطة",
    icon: FolderKanban,
  },
  {
    to: paths.events,
    label: "الفعاليات",
    helper: "اللقاءات والورش القادمة",
    icon: CalendarDays,
  },
  {
    to: paths.clubs,
    label: "الأندية",
    helper: "استكشاف أندية المشاريع",
    icon: Shapes,
  },
  {
    to: paths.volunteering,
    label: "التطوع",
    helper: "الفرص التطوعية المفتوحة",
    icon: HeartHandshake,
  },
  {
    to: paths.integrations,
    label: "التكاملات",
    helper: "التطبيقات المرتبطة بالمنصة",
    icon: Puzzle,
  },
  {
    to: "/operations/feedback",
    label: "الشكاوى",
    helper: "اقتراح أو إبلاغ عن مشكلة",
    icon: MessageSquareText,
  },
  {
    to: paths.settings,
    label: "الإعدادات",
    helper: "تفضيلات الحساب والأمان",
    icon: Settings,
  },
  {
    to: paths.profile,
    label: "الملف الشخصي",
    helper: "بياناتك الشخصية",
    icon: UserCircle,
  },
];

export function DashboardPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [identity, setIdentity] = useState({ membershipNumber: "", name: "" });
  const memberName = identity.membershipNumber === user?.membershipNumber ? identity.name : "";
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const mobileCloseButton = useRef<HTMLButtonElement>(null);
  const isGuestPublicEventView =
    !user &&
    (isPublicEventDetailPath(location.pathname) ||
      /^\/operations\/certificate\/[^/]+$/.test(location.pathname));

  useEffect(() => {
    const refreshUser = () => setUser(getStoredUser());
    window.addEventListener('storage', refreshUser);
    window.addEventListener('member-auth-updated', refreshUser);
    return () => { window.removeEventListener('storage', refreshUser); window.removeEventListener('member-auth-updated', refreshUser); };
  }, []);

  useEffect(() => {
    const membershipNumber = user?.membershipNumber;
    if (!membershipNumber) {
      return;
    }

    let cancelled = false;
    const loadName = () => {
      void fetchProfile(membershipNumber)
        .then(({ profile }) => {
          if (!cancelled)
            setIdentity({ membershipNumber, name: profile.arName?.trim() || profile.enName?.trim() || "" });
        })
        .catch(() => {});
    };
    loadName();
    window.addEventListener("member-profile-updated", loadName);
    return () => {
      cancelled = true;
      window.removeEventListener("member-profile-updated", loadName);
    };
  }, [user?.membershipNumber, location.pathname]);

  useEffect(() => {
    if (!isMobileSidebarOpen) {
      return;
    }

    const desktop = window.matchMedia("(min-width: 64rem)");
    if (desktop.matches) return;
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setIsMobileSidebarOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    const menuTrigger = mobileMenuButton.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    mobileCloseButton.current?.focus();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileSidebarOpen(false);
    };
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleEscape);
      desktop.removeEventListener("change", closeOnDesktop);
      if (!desktop.matches) menuTrigger?.focus();
    };
  }, [isMobileSidebarOpen]);

  if (isGuestPublicEventView) {
    return (
      <PublicEventShell>
        <Outlet />
      </PublicEventShell>
    );
  }

  if (!user) {
    const sharedForm = location.pathname.match(
      /^\/operations\/forms\/([^/]+)\/?$/,
    );
    if (sharedForm && sharedForm[1] !== "new")
      return <Navigate to={`/forms/${sharedForm[1]}`} replace />;
    const isMarketingHome =
      location.pathname === "/" || location.pathname === "";
    if (isMarketingHome) {
      return <HomePage />;
    }

    return (
      <>
        <Seo
          title="تسجيل الدخول"
          description="سجّل الدخول للوصول إلى لوحة التحكم ومتابعة المشاريع والفعاليات والأندية."
          noIndex
        />
        <LoginPanel onSuccess={() => setUser(getStoredUser())} />
      </>
    );
  }

  const sidebarItems: SidebarItem[] = SIDEBAR_ITEMS;

  const currentSection = sidebarItems.find(({ to }) =>
    to === "/"
      ? location.pathname === "/"
      : location.pathname === to || location.pathname.startsWith(to + "/"),
  );

  const handleMobileNavigation = () => {
    setIsMobileSidebarOpen(false);
  };

  const handleLogout = () => {
    clearStoredAuth();
    setUser(null);
    handleMobileNavigation();
    navigate(paths.home, { replace: true });
    void logout().catch(() => {});
  };

  return (
    <>
      <Seo
        title="لوحة التحكم"
        description="لوحة التحكم الخاصة بالأعضاء في منصة أعضاء إبتكار لمتابعة المشاريع والفعاليات والأندية."
        noIndex
      />
      <main
        className="member-workspace"
        dir="rtl"
        style={
          {
            "--dashboard-sidebar-width": isSidebarCollapsed
              ? "4.9rem"
              : "16.25rem",
          } as CSSProperties
        }
      >
        <header className="workspace-mobile-header" inert={isMobileSidebarOpen}>
          <div className="flex items-center gap-3">
            <img
              src="/logo-ivory.svg"
              alt=""
              className="size-9 rounded-lg bg-[#103c34]"
            />
            <span className="font-bold">منصّة تجمّع إبتكار</span>
          </div>
          <button
            ref={mobileMenuButton}
            type="button"
            className="workspace-icon-button"
            onClick={() => setIsMobileSidebarOpen(true)}
            aria-label="فتح القائمة"
            aria-expanded={isMobileSidebarOpen}
            aria-controls="workspace-sidebar"
          >
            <Menu size={21} />
          </button>
        </header>

        {isMobileSidebarOpen && (
          <div
            aria-hidden="true"
            className="workspace-overlay"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        )}

        <aside
          id="workspace-sidebar"
          className="workspace-sidebar"
          data-open={isMobileSidebarOpen}
          data-collapsed={isSidebarCollapsed}
        >
          <div className="workspace-brand">
            <img
              src="/logo-ivory.svg"
              alt=""
              className="size-10 shrink-0 rounded-xl"
            />
            <div className="workspace-nav-label min-w-0">
              <p className="font-bold text-white">تجمّع إبتكار</p>
              <p className="mt-1 text-xs text-[#a8c3b9]">
                نظام إدارة المتطوّعين
              </p>
            </div>
            <button
              type="button"
              className="workspace-icon-button workspace-desktop-toggle"
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              aria-label={isSidebarCollapsed ? "توسيع القائمة" : "طي القائمة"}
              aria-expanded={!isSidebarCollapsed}
            >
              {isSidebarCollapsed ? (
                <ChevronLeft size={17} />
              ) : (
                <ChevronRight size={17} />
              )}
            </button>
            <button
              ref={mobileCloseButton}
              type="button"
              className="workspace-icon-button workspace-mobile-close"
              onClick={() => setIsMobileSidebarOpen(false)}
              aria-label="إغلاق القائمة"
            >
              <X size={20} />
            </button>
          </div>

          <nav aria-label="التنقّل الرئيسي" className="workspace-nav">
            {sidebarItems.map(({ to, label, helper, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={handleMobileNavigation}
                className="workspace-nav-link"
                data-workspace-active={
                  to === "/operations/requests" &&
                  location.pathname.startsWith("/operations/")
                }
                title={isSidebarCollapsed ? label : undefined}
                aria-label={label}
              >
                <Icon className="size-[18px] shrink-0" />
                <span className="workspace-nav-label font-semibold">
                  {label}
                </span>
                <span className="sr-only">{helper}</span>
              </NavLink>
            ))}
          </nav>

          <div className="workspace-account">
            <Link
              to={paths.profile}
              onClick={handleMobileNavigation}
              className="workspace-account-profile"
              aria-label="الملف الشخصي"
            >
              <span className="workspace-avatar">
                <UserCircle size={21} />
              </span>
              <div className="workspace-nav-label min-w-0">
                <p
                  className="truncate text-sm font-bold text-white"
                  title={memberName || undefined}
                >
                  {memberName || "حساب العضو"}
                </p>
                <p className="truncate text-xs text-[#b1cac0]" dir="ltr">
                  {user.email}
                </p>
                <p className="mt-1 text-xs text-[#b1cac0]">
                  رقم العضوية <bdi>{user.membershipNumber}</bdi>
                </p>
              </div>
            </Link>
            <Link
              to={paths.welcome}
              onClick={handleMobileNavigation}
              className="workspace-nav-link"
              title="العودة إلى الصفحة الرئيسية"
              aria-label="العودة إلى الصفحة الرئيسية"
            >
              <Home className="size-4 shrink-0" />
              <span className="workspace-nav-label">العودة إلى الرئيسية</span>
            </Link>
            <button
              type="button"
              className="workspace-nav-link w-full"
              onClick={handleLogout}
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="size-4 shrink-0" />
              <span className="workspace-nav-label">تسجيل الخروج</span>
            </button>
          </div>
        </aside>

        <div
          className="workspace-content"
          data-has-footer={
            location.pathname.replace(/\/+$/, "") === paths.settings
          }
          inert={isMobileSidebarOpen}
        >
          <div className="workspace-topbar">
            <span>لوحة التحكم</span>
            {currentSection && (
              <>
                <ChevronLeft size={14} aria-hidden="true" />
                <strong>{currentSection.label}</strong>
              </>
            )}
          </div>
          <section className="workspace-page">
            <Outlet />
          </section>
          {location.pathname.replace(/\/+$/, "") === paths.settings && (
            <SiteFooter member />
          )}
        </div>
      </main>
    </>
  );
}
