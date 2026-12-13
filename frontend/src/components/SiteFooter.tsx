import { ArrowUp } from "lucide-react";
import { Link } from "react-router-dom";
import { paths } from "../routes/paths";
import "./site-footer.css";

export function SiteFooter({ member = false }: { member?: boolean }) {
  const links = member
    ? [
        [paths.home, "الرئيسية"],
        [paths.volunteering, "فرص التطوّع"],
        [paths.events, "الفعاليات"],
        [paths.settings, "الإعدادات"],
      ]
    : [
        [paths.welcome, "الرئيسية"],
        [paths.login, "تسجيل الدخول"],
        ["/signup", "الانتساب للتجمّع"],
      ];
  return (
    <footer className="site-footer" dir="rtl">
      <div className="site-footer-inner">
        <div className="site-footer-main">
          <Link
            to={member ? paths.home : paths.welcome}
            className="site-footer-brand"
            aria-label="تجمّع إبتكار — الرئيسية"
          >
            <img src="/logo-ivory.svg" alt="" width="38" height="38" />
            <div>
              <p>تجمّع إبتكار</p>
              <span>منصّة الأعضاء والمتطوّعين</span>
            </div>
          </Link>
          <nav aria-label="روابط تذييل الصفحة">
            {links.map(([to, label]) => (
              <Link key={to} to={to}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="site-footer-bottom">
          <p>
            © <bdi>{new Date().getFullYear()}</bdi> تجمّع إبتكار
          </p>
          <button
            type="button"
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                  .matches
                  ? "auto"
                  : "smooth",
              })
            }
          >
            <ArrowUp size={15} aria-hidden />
            العودة للأعلى
          </button>
        </div>
      </div>
    </footer>
  );
}
