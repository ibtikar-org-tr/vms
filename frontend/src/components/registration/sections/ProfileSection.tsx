import { useEffect, useState } from "react";
import { SectionCard } from "../SectionCard.tsx";
import { SearchableTagsField } from "../SearchableTagsField.tsx";
import { SocialMediaLinksField } from "./profile-section/SocialMediaLinksField.tsx";
import {
  POPULAR_LANGUAGES_INITIAL_SUGGESTIONS,
  POPULAR_LANGUAGE_OPTIONS,
} from "../../../config/languages.ts";
import {
  SKILL_CATALOG,
  SKILL_CATALOG_SUGGESTIONS,
  withCustomSkills,
} from "../../../config/skill-catalog";
import type { SearchableTagOption } from "../SearchableTagsField";
import { fetchSkills } from "../../../api/vms.ts";
import type { RegistrationFormData } from "../../../types/registration.ts";

type ProfileSectionProps = {
  data: RegistrationFormData;
  onPendingTagChange?: (
    field: "interests" | "languages",
    value: string,
  ) => void;
  commitTagsOnBlur?: boolean;
  onFieldChange: (field: keyof RegistrationFormData, value: string) => void;
};

export function ProfileSection({
  data,
  onFieldChange,
  commitTagsOnBlur = false,
  onPendingTagChange,
}: ProfileSectionProps) {
  const [availableSkills, setAvailableSkills] =
    useState<SearchableTagOption[]>(SKILL_CATALOG);
  const [isLoadingSkills, setIsLoadingSkills] = useState(true);

  useEffect(() => {
    const loadSkills = async () => {
      try {
        const response = await fetchSkills();
        const skillNames = response.skills.map((skill) => skill.name);
        setAvailableSkills(withCustomSkills(skillNames));
      } catch (error) {
        console.error("Failed to load skills:", error);
        setAvailableSkills(SKILL_CATALOG);
      } finally {
        setIsLoadingSkills(false);
      }
    };

    loadSkills();
  }, []);

  return (
    <SectionCard
      title="الملف الشخصي والبيانات"
      subtitle="روابط التواصل والاهتمامات."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <SocialMediaLinksField
            id="social-media-links"
            label="روابط وسائل التواصل"
            value={data.socialMediaLinks}
            onChange={(value) => onFieldChange("socialMediaLinks", value)}
          />
        </div>

        <div className="md:col-span-2">
          <SearchableTagsField
            onPendingValueChange={(value) =>
              onPendingTagChange?.("interests", value)
            }
            commitOnBlur={commitTagsOnBlur}
            id="interests"
            label="الاهتمامات (التي تودّ تعلّمها)"
            preferredPlacement="above"
            required
            value={data.interests}
            options={availableSkills}
            initialSuggestions={SKILL_CATALOG_SUGGESTIONS}
            placeholder={
              isLoadingSkills
                ? "جاري التحميل..."
                : "ابحث عن اهتمام أو أضف اهتمامًا مخصصًا"
            }
            pendingSelectionHint="كتبتَ اهتمامًا لكن لم يُضَف بعد. اضغط على الاهتمام في القائمة أو اضغط Enter لإضافته."
            onChange={(value) => onFieldChange("interests", value)}
          />
        </div>
        <div className="md:col-span-2">
          <SearchableTagsField
            onPendingValueChange={(value) =>
              onPendingTagChange?.("languages", value)
            }
            commitOnBlur={commitTagsOnBlur}
            id="languages"
            label="اللغات"
            value={data.languages}
            options={POPULAR_LANGUAGE_OPTIONS}
            initialSuggestions={POPULAR_LANGUAGES_INITIAL_SUGGESTIONS}
            allowCustom={false}
            placeholder="ابحث باسم اللغة بالعربية أو بلغتها الأصلية"
            pendingSelectionHint="كتبتَ لغة لكن لم تُضف بعد. اضغط على اللغة في القائمة أو اضغط Enter لإضافتها."
            onChange={(value) => onFieldChange("languages", value)}
          />
        </div>
      </div>
    </SectionCard>
  );
}
