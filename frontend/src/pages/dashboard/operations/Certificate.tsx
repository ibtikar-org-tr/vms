import { formatDate } from '../../../utils/date-format'
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { fetchPublicJson } from "../../../api/client";
import { Feedback, Loading } from "./shared";
type Certificate = {
  name: string;
  title: string;
  project_name: string;
  minutes: number;
  reviewed_at: string;
  verified: boolean;
};
export function Certificate({ token }: { token: string }) {
  const [data, setData] = useState<Certificate | null>(null),
    [error, setError] = useState(""),
    [qr, setQr] = useState("");
  useEffect(() => {
    let active = true;
    fetchPublicJson<{ certificate: Certificate }>(
      `/certificates/${encodeURIComponent(token)}`,
    )
      .then(async (r) => {
        if (active) {
          setData(r.certificate);
          setQr(
            await QRCode.toDataURL(
              `${location.origin}/operations/certificate/${token}`,
              { width: 110, margin: 1 },
            ),
          );
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token]);
  if (error) return <Feedback error={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <div className="ops-toolbar">
        <p>شهادة مبنية على سجل ساعات معتمد۔</p>
        <button className="ops-button primary" onClick={() => window.print()}>
          طباعة أو حفظ الشهادة
        </button>
      </div>
      <section className="ops-certificate">
        <img
          src="/logo-ivory.svg"
          className="ops-certificate-logo"
          alt="ابتكار"
        />
        <p>تجمّع ابتكار</p>
        <h2>شهادة مشاركة تطوّعية</h2>
        <p>يشهد سجل المنصّة بأن</p>
        <h3>{data.name}</h3>
        <p>شارك في</p>
        <strong>{data.title}</strong>
        <p>ضمن مشروع {data.project_name}</p>
        <div className="ops-certificate-hours">
          {(data.minutes / 60).toFixed(1)} <span>ساعة تطوّعية معتمدة</span>
        </div>
        <p>
          تاريخ الاعتماد: {formatDate(data.reviewed_at)}
        </p>
        <img src={qr} width={110} height={110} alt="رابط التحقق من الشهادة" />
        <small>معرّف التحقّق</small>
        <code dir="ltr">{token}</code>
        <p className="ops-muted">
          هذه شهادة صادرة من سجل المنصّة، وليست اعتماداً مهنياً خارجياً۔
        </p>
      </section>
    </>
  );
}
