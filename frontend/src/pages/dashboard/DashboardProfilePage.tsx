import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchProfile,
  resendEmailVerification,
  updateProfile,
  uploadProfilePicture,
} from "../../api/vms";
import type { MemberProfile } from "../../types/profile";
import type { RegistrationFormData } from "../../types/registration";
import { getStoredUser } from "../../utils/auth";
import { VolunteerImpact } from "../../components/dashboard/VolunteerImpact";
import { AchievementsPanel } from "../../components/dashboard/AchievementsPanel";
import { formatDateEnCA } from "../../utils/date-format";
import {
  Edit2,
  Save,
  X,
  User,
  Mail,
  Phone,
  MapPin,
  GraduationCap,
  Award,
  Globe,
  Heart,
  Calendar,
  Hash,
  Shield,
  Languages,
} from "lucide-react";

const PersonalInfoSection = lazy(() =>
  import("../../components/registration/sections/PersonalInfoSection").then(
    (module) => ({ default: module.PersonalInfoSection }),
  ),
);
const EducationSection = lazy(() =>
  import("../../components/registration/sections/EducationSection").then(
    (module) => ({ default: module.EducationSection }),
  ),
);
const ProfileSection = lazy(() =>
  import("../../components/registration/sections/ProfileSection").then(
    (module) => ({ default: module.ProfileSection }),
  ),
);

const READ_ONLY_FIELDS = new Set([
  "membershipNumber",
  "email",
  "telegramId",
  "telegramUsername",
]);

function profileToFormData(profile: MemberProfile): RegistrationFormData {
  return {
    email: profile.email,
    enName: profile.enName ?? "",
    arName: profile.arName ?? "",
    phoneNumber: profile.phoneNumber ?? "",
    sex: profile.sex ?? "",
    dateOfBirth: profile.dateOfBirth ?? "",
    country: profile.country ?? "",
    region: profile.region ?? "",
    city: profile.city ?? "",
    address: profile.address ?? "",
    educationLevel: profile.educationLevel ?? "",
    school: profile.school ?? "",
    graduationYear: profile.graduationYear?.toString() ?? "",
    fieldOfStudy: profile.fieldOfStudy ?? "",
    bloodType: profile.bloodType ?? "",
    socialMediaLinks: profile.socialMediaLinks ?? "",
    interests: profile.interests ?? "",
    skills: profile.skills ?? "",
    languages: profile.languages ?? "",
    whereHeardAboutUs: "",
    motivationLetter: "",
    friendsOnPlatform: "",
    interestInVolunteering: "",
    previousExperience: "",
    bylawsAcknowledgement: "",
  };
}

export function DashboardProfilePage() {
  const membershipNumber = getStoredUser()?.membershipNumber ?? null;
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [isUploadingPicture, setIsUploadingPicture] = useState(false);
  const [pictureError, setPictureError] = useState("");
  const formDataRef = useRef<RegistrationFormData | null>(null);
  const savingRef = useRef(false);
  const pendingTagsRef = useRef<Record<string, string>>({});
  const [saveMessage, setSaveMessage] = useState("");
  const [formData, setFormData] = useState<RegistrationFormData | null>(null);

  useEffect(() => {
    if (!membershipNumber) {
      setHasError(true);
      setIsLoading(false);
      return;
    }

    const currentMembershipNumber = membershipNumber;

    setIsLoading(true);

    const controller = new AbortController();

    async function loadProfile() {
      try {
        const payload = await fetchProfile(currentMembershipNumber);

        if (!controller.signal.aborted) {
          setProfile(payload.profile);
          formDataRef.current = profileToFormData(payload.profile);
          setFormData(formDataRef.current);
          setHasError(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setHasError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      controller.abort();
    };
  }, [membershipNumber]);

  const hasUnsavedChanges = () => isEditMode && !!profile && (
    JSON.stringify(formDataRef.current) !== JSON.stringify(profileToFormData(profile)) ||
    Object.values(pendingTagsRef.current).some(value => value.trim())
  );
  useEffect(() => {
    if (!isEditMode) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(formDataRef.current) !== JSON.stringify(profileToFormData(profile!)) || Object.values(pendingTagsRef.current).some(value => value.trim())) { event.preventDefault(); event.returnValue = ''; }
    };
    const leaving = (event: MouseEvent) => {
      const link = (event.target as Element)?.closest('a[href]');
      if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || link.getAttribute('target') === '_blank') return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('#') || new URL(href, location.href).href === location.href) return;
      const dirty = JSON.stringify(formDataRef.current) !== JSON.stringify(profileToFormData(profile!)) || Object.values(pendingTagsRef.current).some(value => value.trim());
      if (dirty && !window.confirm('لديك تغييرات غير محفوظة. هل تريد مغادرة الصفحة؟')) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', leaving, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', leaving, true); };
  }, [isEditMode, profile]);
  const handleEditClick = () => {
    pendingTagsRef.current = {};
    setIsEditMode(true);
    setSaveMessage("");
    setSaveError("");
  };

  const handleCancel = () => {
    if (hasUnsavedChanges() && !window.confirm("هل تريد إلغاء التغييرات غير المحفوظة؟")) return;
    pendingTagsRef.current = {};
    setIsEditMode(false);
    setSaveError("");
    if (profile && formData) {
      formDataRef.current = profileToFormData(profile);
      setFormData(formDataRef.current);
    }
  };

  const handleFieldChange = (
    field: keyof RegistrationFormData,
    value: string,
  ) => {
    if (READ_ONLY_FIELDS.has(field)) {
      return;
    }
    if (!formDataRef.current || savingRef.current) return;
    formDataRef.current = { ...formDataRef.current, [field]: value };
    setFormData(formDataRef.current);
  };

  const handleSave = async () => {
    const currentDraft = formDataRef.current;
    const pendingTags = Object.fromEntries(
      Object.entries(pendingTagsRef.current)
        .filter(([, value]) => value.trim())
        .map(([field, value]) => {
          const selected =
            currentDraft?.[field as keyof RegistrationFormData] || "";
          const values = [...selected.split(/[,،\n]/), ...value.split(/[,،\n]/)]
            .map((v) => v.trim())
            .filter(Boolean);
          return [
            field,
            [...new Map(values.map((v) => [v.toLowerCase(), v])).values()].join(
              ", ",
            ),
          ];
        }),
    );
    const formData = currentDraft ? { ...currentDraft, ...pendingTags } : null;
    if (!membershipNumber || !formData || !profile || savingRef.current) {
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setSaveError("");

    try {
      if (
        formData.graduationYear &&
        !/^\d{4}$/.test(formData.graduationYear.trim())
      )
        throw new Error("أدخل سنة التخرج بأربعة أرقام أو اتركها فارغة.");
      const updatePayload = {
        enName: formData.enName,
        arName: formData.arName,
        phoneNumber: formData.phoneNumber,
        sex: formData.sex,
        dateOfBirth: formData.dateOfBirth,
        country: formData.country,
        region: formData.region,
        city: formData.city,
        address: formData.address,
        educationLevel: formData.educationLevel,
        school: formData.school,
        graduationYear: formData.graduationYear
          ? Number.parseInt(formData.graduationYear, 10)
          : null,
        fieldOfStudy: formData.fieldOfStudy,
        bloodType: formData.bloodType,
        socialMediaLinks: formData.socialMediaLinks,
        interests: formData.interests,
        skills: formData.skills,
        languages: formData.languages,
      };

      const original = profileToFormData(profile);
      const changedPayload = Object.fromEntries(
        Object.entries(updatePayload).filter(
          ([key]) =>
            formData[key as keyof RegistrationFormData] !==
            original[key as keyof RegistrationFormData],
        ),
      ) as Partial<typeof updatePayload>;
      const response = Object.keys(changedPayload).length
        ? await updateProfile(membershipNumber, changedPayload)
        : { profile };
      formDataRef.current = profileToFormData(response.profile);
      setProfile(response.profile);
      setFormData(profileToFormData(response.profile));
      setIsEditMode(false);
      setSaveMessage("تم حفظ تغييرات الملف الشخصي.");
      window.dispatchEvent(new Event("member-profile-updated"));
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "حدث خطأ أثناء حفظ البيانات",
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const profileSections = useMemo(() => {
    const fallback = "-";
    const sexLabel =
      profile?.sex === "male"
        ? "ذكر"
        : profile?.sex === "female"
          ? "أنثى"
          : (profile?.sex ?? fallback);

    return [
      {
        title: "المعلومات الأساسية",
        icon: User,
        items: [
          {
            label: "الاسم بالإنكليزية",
            value: profile?.enName ?? fallback,
            field: "enName",
            icon: User,
          },
          {
            label: "الاسم بالعربية",
            value: profile?.arName ?? fallback,
            field: "arName",
            icon: User,
          },
          {
            label: "البريد الإلكتروني",
            value: profile?.email
              ? `${profile.email}${profile.emailVerified ? "" : " — غير مؤكد"}`
              : fallback,
            field: "email",
            icon: Mail,
          },
          {
            label: "رقم العضوية",
            value: profile?.membershipNumber ?? fallback,
            field: "membershipNumber",
            icon: Hash,
          },
          {
            label: "رقم الهاتف",
            value: profile?.phoneNumber ?? fallback,
            field: "phoneNumber",
            icon: Phone,
          },
          { label: "الجنس", value: sexLabel, field: "sex", icon: Shield },
          {
            label: "تاريخ الميلاد",
            value: profile?.dateOfBirth
              ? formatDateEnCA(profile.dateOfBirth)
              : fallback,
            field: "dateOfBirth",
            icon: Calendar,
          },
        ],
      },
      {
        title: "العنوان والموقع",
        icon: MapPin,
        items: [
          {
            label: "الدولة",
            value: profile?.country ?? fallback,
            field: "country",
            icon: Globe,
          },
          {
            label: "المنطقة",
            value: profile?.region ?? fallback,
            field: "region",
            icon: MapPin,
          },
          {
            label: "المدينة",
            value: profile?.city ?? fallback,
            field: "city",
            icon: MapPin,
          },
          {
            label: "العنوان",
            value: profile?.address ?? fallback,
            field: "address",
            icon: MapPin,
          },
        ],
      },
      {
        title: "التعليم",
        icon: GraduationCap,
        items: [
          {
            label: "المستوى التعليمي",
            value: profile?.educationLevel ?? fallback,
            field: "educationLevel",
            icon: GraduationCap,
          },
          {
            label: "المدرسة / الجامعة",
            value: profile?.school ?? fallback,
            field: "school",
            icon: GraduationCap,
          },
          {
            label: "سنة التخرج",
            value: profile?.graduationYear
              ? String(profile.graduationYear)
              : fallback,
            field: "graduationYear",
            icon: Calendar,
          },
          {
            label: "مجال الدراسة",
            value: profile?.fieldOfStudy ?? fallback,
            field: "fieldOfStudy",
            icon: Award,
          },
        ],
      },
      {
        title: "الاهتمامات واللغات",
        icon: Award,
        items: [
          {
            label: "الاهتمامات",
            value: profile?.interests ?? fallback,
            field: "interests",
            icon: Heart,
          },
          {
            label: "اللغات",
            value: profile?.languages ?? fallback,
            field: "languages",
            icon: Languages,
          },
          {
            label: "زمرة الدم",
            value: profile?.bloodType ?? fallback,
            field: "bloodType",
            icon: Heart,
          },
        ],
      },
    ];
  }, [profile]);

  const profileCompletion = useMemo(() => {
    if (!profile) return 0;

    const fields = [
      profile.enName,
      profile.arName,
      profile.phoneNumber,
      profile.sex,
      profile.dateOfBirth,
      profile.country,
      profile.region,
      profile.city,
      profile.educationLevel,
      profile.school,
      profile.graduationYear,
      profile.fieldOfStudy,
      profile.skills,
      profile.interests,
      profile.languages,
    ];

    const filledFields = fields.filter((field) => {
      if (field === undefined || field === null) return false;
      return typeof field === "string" ? field.trim() !== "" : true;
    }).length;
    return Math.round((filledFields / fields.length) * 100);
  }, [profile]);

  if (isLoading) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="animate-pulse space-y-6">
          {/* Header skeleton */}
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-slate-200 rounded-full"></div>
            <div className="space-y-2">
              <div className="h-6 bg-slate-200 rounded w-48"></div>
              <div className="h-4 bg-slate-200 rounded w-32"></div>
              <div className="h-4 bg-slate-200 rounded w-40"></div>
            </div>
          </div>

          {/* Content skeleton */}
          <div className="space-y-8">
            {[1, 2, 3, 4].map((section) => (
              <div key={section} className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-slate-200 rounded-lg"></div>
                  <div className="h-6 bg-slate-200 rounded w-32"></div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {[1, 2, 3, 4].map((item) => (
                    <div
                      key={item}
                      className="h-16 bg-slate-100 rounded-lg"
                    ></div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (hasError) {
    return (
      <section className="rounded-xl border border-red-200 bg-red-50 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-red-100 rounded-full">
            <X className="h-6 w-6 text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-red-900">
              خطأ في تحميل البيانات
            </h3>
            <p className="text-sm text-red-700">
              تعذر تحميل بيانات الملف الشخصي. يرجى المحاولة مرة أخرى.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (!profile || !formData) {
    return null;
  }

  return (
    <div className="member-profile-page space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-5">
          <div className="flex items-center gap-4">
            <div className={isEditMode ? "relative" : "hidden"}>
              {profile.profilePictureUrl ? (
                <img
                  src={profile.profilePictureUrl}
                  alt=""
                  className="h-16 w-16 rounded-xl object-cover ring-2 ring-blue-100"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600">
                  <User className="h-6 w-6 text-white" />
                </div>
              )}
              <label className="mt-2 block cursor-pointer text-center text-xs font-medium text-blue-700 hover:text-blue-800">
                {isUploadingPicture ? "جارٍ الرفع…" : "تغيير الصورة"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  disabled={isUploadingPicture}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    setPictureError("");
                    setIsUploadingPicture(true);
                    void uploadProfilePicture(file)
                      .then((result) => {
                        setProfile((current) =>
                          current
                            ? {
                                ...current,
                                profilePictureUrl: result.profilePictureUrl,
                              }
                            : current,
                        );
                      })
                      .catch((error: unknown) => {
                        setPictureError(
                          error instanceof Error
                            ? error.message
                            : "تعذر رفع الصورة",
                        );
                      })
                      .finally(() => setIsUploadingPicture(false));
                  }}
                />
              </label>
              {pictureError ? (
                <p className="mt-1 text-xs text-red-600">{pictureError}</p>
              ) : null}
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">الملف الشخصي</h1>
              <p className="text-sm text-slate-600">
                {isEditMode
                  ? "تعديل البيانات الشخصية"
                  : "إدارة ومراجعة معلوماتك الشخصية"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {!isEditMode && (
              <div className="text-center">
                <div className="text-sm font-bold text-slate-900">
                  {profileCompletion}%
                </div>
                <div className="text-xs text-slate-500">إكمال الملف</div>
                <div className="w-16 h-2 bg-slate-200 rounded-full mt-1">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-300"
                    style={{ width: `${profileCompletion}%` }}
                  ></div>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              {!isEditMode ? (
                <button
                  onClick={handleEditClick}
                  className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-100 hover:shadow-sm"
                >
                  <Edit2 className="h-4 w-4" />
                  تعديل الملف
                </button>
              ) : (
                <>
                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-medium text-green-700 transition hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-sm"
                  >
                    <Save className="h-4 w-4" />
                    {isSaving ? "جاري الحفظ..." : "حفظ التغييرات"}
                  </button>
                  <button
                    onClick={handleCancel}
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-sm"
                  >
                    <X className="h-4 w-4" />
                    إلغاء
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {isEditMode && <div className="profile-save-bar" role="region" aria-label="حفظ الملف الشخصي">
          <span>احفظ تغييراتك قبل مغادرة الصفحة.</span>
          <button type="button" className="ops-button primary" disabled={isSaving} onClick={handleSave}>{isSaving ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}</button>
          <button type="button" className="ops-button" disabled={isSaving} onClick={handleCancel}>إلغاء</button>
        </div>}
        {saveMessage && (
          <p role="status" className="mb-4 text-sm text-emerald-800">
            {saveMessage}
          </p>
        )}
        {saveError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4">
            <p role="alert" className="text-sm text-red-600">
              {saveError}
            </p>
          </div>
        )}

        {!isEditMode ? (
          <div className="space-y-8">
            {/* Profile Header */}
            <div className="profile-identity">
              <div className="profile-portrait">
                {profile.profilePictureUrl ? (
                  <img
                    src={profile.profilePictureUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>
                    {(profile.arName || profile.enName || "عضو")
                      .trim()
                      .charAt(0)}
                  </span>
                )}
              </div>
              <div>
                <h3 className="text-2xl font-extrabold text-slate-900">
                  {profile?.arName || profile?.enName || "المستخدم"}
                </h3>
                {profile.arName && profile.enName && (
                  <p className="mt-1 text-sm text-slate-500" dir="ltr">
                    {profile.enName}
                  </p>
                )}
                <p className="mt-2 text-xs text-slate-600">
                  رقم العضوية: {profile?.membershipNumber}
                </p>
                <p className="break-all text-sm text-slate-500">
                  <bdi>{profile?.email}</bdi>
                  {profile && !profile.emailVerified ? (
                    <span className="mr-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                      غير مؤكد
                    </span>
                  ) : null}
                </p>
                {profile && !profile.emailVerified ? (
                  <div className="mt-2">
                    <button
                      type="button"
                      disabled={isResendingVerification}
                      onClick={() => {
                        setVerificationMessage("");
                        setIsResendingVerification(true);
                        void resendEmailVerification(profile.membershipNumber)
                          .then((response) =>
                            setVerificationMessage(response.message),
                          )
                          .catch((error: unknown) => {
                            setVerificationMessage(
                              error instanceof Error
                                ? error.message
                                : "تعذّر إرسال رابط التأكيد.",
                            );
                          })
                          .finally(() => setIsResendingVerification(false));
                      }}
                      className="text-xs font-bold text-cyan-800 underline disabled:opacity-60"
                    >
                      {isResendingVerification
                        ? "جارٍ الإرسال..."
                        : "إعادة إرسال رابط التأكيد"}
                    </button>
                    {verificationMessage ? (
                      <p className="mt-1 text-xs text-slate-600">
                        {verificationMessage}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            <VolunteerImpact />
            <AchievementsPanel membershipNumber={profile.membershipNumber} />
            {profile.biography?.trim() && (
              <section className="profile-about">
                <h2>نبذة عنّي</h2>
                <p className="whitespace-pre-wrap text-sm leading-7 text-slate-600">
                  {profile.biography}
                </p>
              </section>
            )}
            <div className="profile-details-grid">
              {profileSections.map((section) => {
                const SectionIcon = section.icon;
                const items = section.items.filter(
                  (item) =>
                    !["enName", "arName", "email", "membershipNumber"].includes(
                      item.field,
                    ) &&
                    item.value.trim() !== "" &&
                    item.value !== "-",
                );
                return (
                  <section
                    key={section.title}
                    className="profile-detail-section"
                  >
                    <h2>
                      <SectionIcon size={17} aria-hidden="true" />
                      {section.title}
                    </h2>
                    {items.length ? (
                      <dl>
                        {items.map((item) => (
                          <div key={item.field} className="profile-detail-row">
                            <dt>{item.label}</dt>
                            <dd>
                              <bdi>{item.value}</bdi>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-sm text-slate-500">
                        لم تُضف معلومات بعد.
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Edit Mode Header */}
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
              <div className="flex items-center gap-3">
                <Edit2 className="h-5 w-5 text-amber-600" />
                <div>
                  <h4 className="font-medium text-amber-900">وضع التعديل</h4>
                  <p className="text-sm text-amber-700">
                    يمكنك تعديل معلوماتك الشخصية. الحقول ذات الخلفية الرمادية
                    غير قابلة للتعديل.
                  </p>
                </div>
              </div>
            </div>

            {/* Form Sections */}
            <div className="space-y-8">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 rounded-lg">
                    <User className="h-5 w-5 text-blue-600" />
                  </div>
                  <h4 className="text-lg font-semibold text-slate-900">
                    المعلومات الشخصية
                  </h4>
                </div>
                <Suspense
                  fallback={
                    <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
                  }
                >
                  <fieldset disabled={isSaving}>
                    <PersonalInfoSection
                      data={formData}
                      onFieldChange={handleFieldChange}
                      readOnlyFields={READ_ONLY_FIELDS}
                    />
                  </fieldset>
                </Suspense>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-100 rounded-lg">
                    <GraduationCap className="h-5 w-5 text-green-600" />
                  </div>
                  <h4 className="text-lg font-semibold text-slate-900">
                    التعليم
                  </h4>
                </div>
                <Suspense
                  fallback={
                    <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
                  }
                >
                  <fieldset disabled={isSaving}>
                    <EducationSection
                      data={formData}
                      onFieldChange={handleFieldChange}
                    />
                  </fieldset>
                </Suspense>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-purple-100 rounded-lg">
                    <Award className="h-5 w-5 text-purple-600" />
                  </div>
                  <h4 className="text-lg font-semibold text-slate-900">
                    الملف الشخصي والبيانات
                  </h4>
                </div>
                <Suspense
                  fallback={
                    <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
                  }
                >
                  <fieldset disabled={isSaving}>
                    <ProfileSection
                      data={formData}
                      onFieldChange={handleFieldChange}
                      commitTagsOnBlur
                      onPendingTagChange={(field, value) => {
                        pendingTagsRef.current[field] = value;
                      }}
                    />
                  </fieldset>
                </Suspense>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
