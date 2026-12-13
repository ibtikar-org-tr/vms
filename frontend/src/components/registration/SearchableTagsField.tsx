import { useCallback, useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./searchable-tags.css";

export type SearchableTagOption = {
  value: string;
  label: string;
  searchText?: string;
  group?: string;
};

type SearchableTagsFieldProps = {
  id: string;
  name?: string;
  label: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  options: Array<string | SearchableTagOption>;
  initialSuggestions?: string[];
  allowCustom?: boolean;
  placeholder?: string;
  helperText?: string;
  pendingSelectionHint?: string;
  onPendingValueChange?: (value: string) => void;
  commitOnBlur?: boolean;
  hiddenValue?: string;
  renderTag?: (tag: string, onRemove: () => void) => ReactNode;
  preferredPlacement?: "auto" | "above";
};

function normalizeSearch(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .trim();
}

function parseValue(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function dedupe(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const normalized = value.toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(value);
    }
  }

  return result;
}

export function SearchableTagsField({
  id,
  name,
  label,
  required = false,
  value,
  onChange,
  options,
  initialSuggestions = [],
  allowCustom = true,
  placeholder = "ابحث أو اكتب قيمة ثم اضغط Enter",
  helperText,
  pendingSelectionHint = "كتبتَ قيمة لكن لم تُضَف بعد. اضغط على الخيار في القائمة أو اضغط Enter لإضافته.",
  onPendingValueChange,
  commitOnBlur = false,
  hiddenValue,
  renderTag,
  preferredPlacement = "auto",
}: SearchableTagsFieldProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [dropdownStyle, setDropdownStyle] = useState({
    top: 0,
    left: 0,
    width: 260,
    maxHeight: 320,
    above: false,
  });

  const selected = useMemo(() => parseValue(value), [value]);
  const selectedSet = useMemo(
    () => new Set(selected.map((item) => item.toLowerCase())),
    [selected],
  );

  const normalizedOptions = useMemo<SearchableTagOption[]>(() => {
    return options.map((option) => {
      if (typeof option === "string") {
        return {
          value: option,
          label: option,
          searchText: option,
        };
      }

      return {
        value: option.value,
        label: option.label,
        group: option.group,
        searchText: option.searchText ?? `${option.label} ${option.value}`,
      };
    });
  }, [options]);

  const optionsByValue = useMemo(() => {
    const map = new Map<string, SearchableTagOption>();
    for (const option of normalizedOptions) {
      map.set(option.value.toLowerCase(), option);
    }
    return map;
  }, [normalizedOptions]);

  const categories = useMemo(
    () => [
      ...new Set(
        normalizedOptions
          .map((option) => option.group)
          .filter((group): group is string => Boolean(group)),
      ),
    ],
    [normalizedOptions],
  );
  const filteredOptions = useMemo(() => {
    const text = normalizeSearch(query);
    const available = normalizedOptions.filter(
      (option) =>
        !selectedSet.has(option.value.toLowerCase()) &&
        (!category || category === option.group) &&
        (!text ||
          normalizeSearch(
            `${option.label} ${option.searchText || ""} ${option.value}`,
          ).includes(text)),
    );
    if (text || category) return available;
    const preferred = new Map(
      initialSuggestions.map((value, index) => [value.toLowerCase(), index]),
    );
    return [...available].sort(
      (a, b) =>
        (preferred.get(a.value.toLowerCase()) ?? 10000) -
        (preferred.get(b.value.toLowerCase()) ?? 10000),
    );
  }, [normalizedOptions, query, selectedSet, category, initialSuggestions]);

  const showPendingSelectionHint = Boolean(
    pendingSelectionHint && query.trim() && !isFocused,
  );

  const canAddCustom = useMemo(() => {
    if (!allowCustom) {
      return false;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      return false;
    }

    return (
      !selectedSet.has(trimmed.toLowerCase()) &&
      !normalizedOptions.some(
        (option) =>
          normalizeSearch(option.value) === normalizeSearch(trimmed) ||
          normalizeSearch(option.label) === normalizeSearch(trimmed),
      )
    );
  }, [query, selectedSet, allowCustom, normalizedOptions]);

  const updateQuery = (next: string) => {
    setQuery(next);
    setActiveIndex(-1);
    const exact = normalizedOptions.find(
      (option) =>
        option.value.toLowerCase() === next.trim().toLowerCase() ||
        option.label.toLowerCase() === next.trim().toLowerCase(),
    );
    onPendingValueChange?.(exact?.value || (allowCustom ? next.trim() : ""));
  };

  const updateSelected = (next: string[]) => {
    onChange(dedupe(next).join(", "));
  };

  const addTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    if (selectedSet.has(trimmed.toLowerCase())) {
      updateQuery("");
      return;
    }

    updateSelected([...selected, trimmed]);
    updateQuery("");
  };

  const removeTag = (tag: string) => {
    updateSelected(
      selected.filter((item) => item.toLowerCase() !== tag.toLowerCase()),
    );
  };

  const updateDropdownPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) {
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop || 0;
    const bottom = top + (viewport?.height || window.innerHeight);
    const left = viewport?.offsetLeft || 0;
    const viewportWidth = viewport?.width || window.innerWidth;
    if (rect.bottom < top || rect.top > bottom) {
      setIsOpen(false);
      return;
    }
    const below = Math.max(0, bottom - rect.bottom - 8);
    const above = Math.max(0, rect.top - top - 8);
    const openAbove = preferredPlacement === "above"
      ? above >= 100 || above > below
      : below < 220 && above > below;
    const width = Math.min(
      Math.max(rect.width, 260),
      Math.max(0, viewportWidth - 16),
    );
    const next = {
      top: openAbove ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(
        left + 8,
        Math.min(rect.left, left + viewportWidth - width - 8),
      ),
      width,
      maxHeight: Math.min(360, openAbove ? above : below),
      above: openAbove,
    };
    setDropdownStyle((previous) =>
      Object.keys(next).every(
        (key) =>
          previous[key as keyof typeof previous] ===
          next[key as keyof typeof next],
      )
        ? previous
        : next,
    );
  }, [preferredPlacement]);

  useLayoutEffect(() => {
    if (isOpen) {
      // Read DOM geometry before paint; this is synchronization with the portalled popup.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      updateDropdownPosition();
    }
  }, [isOpen, selected.length, updateDropdownPosition]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleWindowChange = () => updateDropdownPosition();
    window.addEventListener("resize", handleWindowChange);
    window.addEventListener("scroll", handleWindowChange, true);
    window.visualViewport?.addEventListener("resize", handleWindowChange);
    window.visualViewport?.addEventListener("scroll", handleWindowChange);

    return () => {
      window.removeEventListener("resize", handleWindowChange);
      window.removeEventListener("scroll", handleWindowChange, true);
      window.visualViewport?.removeEventListener("resize", handleWindowChange);
      window.visualViewport?.removeEventListener("scroll", handleWindowChange);
    };
  }, [isOpen, updateDropdownPosition]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }

      if (!containerRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    dropdownRef.current
      ?.querySelector(`[data-option-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col gap-2 text-sm font-medium text-slate-700"
    >
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="mr-1 font-bold text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>

      <input
        name={name}
        tabIndex={-1}
        aria-hidden="true"
        value={
          typeof hiddenValue === "string" ? hiddenValue : selected.join(", ")
        }
        onChange={() => undefined}
        required={required}
        className="sr-only"
      />

      <div
        ref={triggerRef}
        className="rounded-xl border border-slate-300 bg-white p-2 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-100"
      >
        {selected.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {selected.map((tag) => (
              <div key={tag.toLowerCase()}>
                {renderTag ? (
                  renderTag(tag, () => removeTag(tag))
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">
                    <bdi>{optionsByValue.get(tag.toLowerCase())?.label || tag}</bdi>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full text-teal-700 hover:bg-teal-100"
                      aria-label={`إزالة ${tag}`}
                    >
                      x
                    </button>
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${id}-options`}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 && filteredOptions[activeIndex]
              ? `${id}-option-${activeIndex}`
              : undefined
          }
          value={query}
          onFocus={() => {
            setIsFocused(true);
            setIsOpen(true);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            if (
              !commitOnBlur ||
              dropdownRef.current?.contains(event.relatedTarget as Node | null)
            )
              return;
            const exact = normalizedOptions.find(
              (option) =>
                option.value.toLowerCase() === query.trim().toLowerCase() ||
                option.label.toLowerCase() === query.trim().toLowerCase(),
            );
            if (exact) addTag(exact.value);
            else if (allowCustom && query.trim()) addTag(query);
            setIsOpen(false);
          }}
          onChange={(event) => {
            updateQuery(event.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              setIsOpen(false);
              return;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setIsOpen(true);
              setActiveIndex((index) =>
                Math.max(
                  0,
                  Math.min(
                    filteredOptions.length - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
              return;
            }
            if (
              event.key === "Enter" &&
              activeIndex >= 0 &&
              filteredOptions[activeIndex]
            ) {
              event.preventDefault();
              addTag(filteredOptions[activeIndex].value);
              setActiveIndex(-1);
              return;
            }
            if (
              !event.nativeEvent.isComposing &&
              (event.key === "Enter" || event.key === ",")
            ) {
              event.preventDefault();

              if (query.trim()) {
                const exactMatch = normalizedOptions.find((option) => {
                  return (
                    option.value.toLowerCase() === query.trim().toLowerCase() ||
                    option.label.toLowerCase() === query.trim().toLowerCase()
                  );
                });
                if (exactMatch) {
                  addTag(exactMatch.value);
                } else if (allowCustom) {
                  addTag(query);
                }
              }
            }
          }}
          placeholder={placeholder}
          className="h-9 w-full border-none px-1 text-sm text-slate-900 outline-none placeholder:text-slate-400"
        />
      </div>

      {helperText && (
        <p className="text-xs font-normal text-slate-500/70">{helperText}</p>
      )}

      {showPendingSelectionHint && (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900"
        >
          {pendingSelectionHint}
        </p>
      )}

      {isOpen &&
        createPortal(
          <div
            ref={dropdownRef}
            className="tag-picker-panel"
            dir="rtl"
            style={{
              position: "fixed",
              top: dropdownStyle.top,
              left: dropdownStyle.left,
              width: dropdownStyle.width,
              maxHeight: dropdownStyle.maxHeight,
              transform: dropdownStyle.above ? "translateY(-100%)" : undefined,
              zIndex: 1400,
            }}
          >
            {dropdownStyle.maxHeight > 120 && (
              <div className="tag-picker-toolbar">
                {categories.length ? (
                  <select
                    aria-label={`تصفية ${label} حسب المجال`}
                    value={category}
                    onChange={(event) => {
                      setCategory(event.target.value);
                      setActiveIndex(-1);
                    }}
                  >
                    <option value="">جميع المجالات</option>
                    {categories.map((group) => (
                      <option key={group} value={group}>
                        {group}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>الخيارات المتاحة</span>
                )}
                <span className="tag-picker-count">
                  {filteredOptions.length} نتيجة
                </span>
              </div>
            )}
            <div
              id={`${id}-options`}
              className="tag-picker-results"
              role="listbox"
              aria-label={label}
            >
              {filteredOptions.map((option, index) => (
                <button
                  key={option.value.toLowerCase()}
                  id={`${id}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={activeIndex === index}
                  data-option-index={index}
                  onClick={() => {
                    addTag(option.value);
                    setActiveIndex(-1);
                  }}
                  className="tag-picker-option"
                >
                  <span className="tag-picker-option-label">
                    <bdi>{option.label}</bdi>
                    {option.group && <small>{option.group}</small>}
                  </span>
                  <span className="tag-picker-add">إضافة</span>
                </button>
              ))}
              {!filteredOptions.length && (
                <p className="tag-picker-empty">
                  لا توجد نتائج مطابقة. جرّب كلمة أخرى
                  {category ? " أو غيّر المجال." : "."}
                </p>
              )}
              {canAddCustom && (
                <button
                  type="button"
                  className="tag-picker-option tag-picker-custom"
                  onClick={() => addTag(query)}
                >
                  <span className="tag-picker-option-label">
                    {query.trim()}
                    <small>خيار مخصص</small>
                  </span>
                  <span className="tag-picker-add">إضافة</span>
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
