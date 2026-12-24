"use client";

import { cn } from "@/lib/utils";
import { set } from "date-fns";
import { ChevronDown, ChevronUp, PlusCircle, X } from "lucide-react";
import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  KeyboardEvent,
} from "react";
import { toast } from "react-toastify";
import { LIST_OPEN_ATTR, findExactMatch } from "@/lib/listSearchEnter";

type Option = {
  id: number | string;
  name: string;
  color?: string;
  icon?: React.ReactNode;
};

/** Accent for the "add a custom entry" row — matches the mobile app's blue and
 *  the highlight colour already used for the selected option below. */
const ADD_OPTION_ACCENT = "#20BDFF";

/** Rows mounted per batch when a list is long (see "Render big lists"). */
const RENDER_BATCH = 50;

type AutocompleteProps = {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minChars?: number;
  limit?: number;
  customClassDropdown?: string;
  className?: string;
  dropdownClassName?: string;
  customAddon?: boolean;
  dropdownSearchPlaceholder?: string;
  showDropdownSearch?: boolean;
  allowTyping?: boolean;
  /** Headline shown when the search matches nothing, e.g. "No locations found". */
  noResultsText?: string;
  /** Noun completing `Tap to add "X" as ___`, e.g. "custom location". */
  addCustomLabel?: string;
};

export default function Autocomplete({
  options,
  value,
  onChange,
  placeholder = "Start typing...",
  minChars = 2,
  limit = 15,
  className = "",
  dropdownClassName = "",
  customClassDropdown = "",
  customAddon = false,
  allowTyping = false,
  dropdownSearchPlaceholder = "Search...",
  showDropdownSearch = true,
  noResultsText = "No results found",
  addCustomLabel = "custom entry",
}: AutocompleteProps) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [isTyping, setIsTyping] = useState(false);

  // 🔹 NEW: search inside dropdown
  const [dropdownSearch, setDropdownSearch] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Open upward only when the panel would not fit below (mirrors
  // CustomSelectDropdown). Measured against the viewport, so it adapts to any
  // device; stays downward whenever there is room — unchanged from before.
  const [dropUp, setDropUp] = useState(false);

  /* -----------------------------
     Sync external value
  ----------------------------- */
  useEffect(() => {
    setQuery(value);
  }, [value]);

  /* -----------------------------
     Reset dropdown search when closed
  ----------------------------- */
  useEffect(() => {
    if (!open) setDropdownSearch("");
  }, [open]);

  /* -----------------------------
     Flip above when there isn't room below (runs before paint, so no flash).
     Kept pinned while the page scrolls/resizes.
  ----------------------------- */
  useLayoutEffect(() => {
    if (!open) {
      setDropUp(false);
      return;
    }

    const decide = () => {
      const input = inputRef.current;
      if (!input) return;
      const rect = input.getBoundingClientRect();
      const listHeight = listRef.current?.offsetHeight ?? 0;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      // Only flip up when the panel genuinely overflows below AND there is more
      // room above; otherwise keep the original downward behaviour.
      setDropUp(listHeight > spaceBelow && spaceAbove > spaceBelow);
    };

    decide();
    window.addEventListener("resize", decide);
    window.addEventListener("scroll", decide, true);
    return () => {
      window.removeEventListener("resize", decide);
      window.removeEventListener("scroll", decide, true);
    };
  }, [open]);

  /* -----------------------------
     Outside click close
  ----------------------------- */
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setHighlightIndex(-1);
        setIsTyping(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  /* -----------------------------
     Filter using dropdown search
  ----------------------------- */
  const filteredOptions = useMemo(() => {
    const search = dropdownSearch.toLowerCase();

    if (!search) return options.slice(0, limit);

    return options
      .filter((o) => o.name.toLowerCase().includes(search))
      .slice(0, limit);
  }, [dropdownSearch, options, limit]);

  /* -----------------------------
     Render big lists in batches
  -----------------------------
     Onboarding "Place of Study" passes limit={100000}, so opening it used to
     mount every institution row (+ icon) at once and froze the page. Only
     RENDER the first batch and add more when the list is scrolled near its end
     (or the keyboard highlight moves past it). Search/filter still runs over
     all options. Lists of RENDER_BATCH or fewer (default limit 15) render
     exactly as before. */
  const [renderCount, setRenderCount] = useState(RENDER_BATCH);

  useEffect(() => {
    setRenderCount(RENDER_BATCH);
  }, [open, dropdownSearch, options.length]);

  useEffect(() => {
    if (highlightIndex >= renderCount) {
      setRenderCount(highlightIndex + RENDER_BATCH);
    }
  }, [highlightIndex, renderCount]);

  const visibleOptions =
    filteredOptions.length > renderCount
      ? filteredOptions.slice(0, renderCount)
      : filteredOptions;

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (renderCount >= filteredOptions.length) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200) {
      setRenderCount((c) => c + RENDER_BATCH);
    }
  };

  /* -----------------------------
     Detect exact match for Add option
  ----------------------------- */
  const showAddOption =
    customAddon &&
    dropdownSearch.trim().length >= minChars &&
    !filteredOptions.some(
      (o) => o.name.toLowerCase() === dropdownSearch.toLowerCase(),
    );

  /* -----------------------------
     Keyboard navigation
  ----------------------------- */
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter while choosing from the list must not submit a surrounding <form>.
    // (A free-typed value with no highlighted row may still submit it.)
    if (open && e.key === "Enter" && (!allowTyping || highlightIndex >= 0)) {
      e.preventDefault();
    }
    if (!open || filteredOptions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((prev) =>
        prev < filteredOptions.length - 1 ? prev + 1 : 0,
      );
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((prev) =>
        prev > 0 ? prev - 1 : filteredOptions.length - 1,
      );
    }

    if (e.key === "Enter") {
      if (highlightIndex >= 0) {
        selectOption(filteredOptions[highlightIndex].name);
      } else if (customAddon && showAddOption) {
        selectOption(dropdownSearch);
      }
    }

    if (e.key === "Escape") {
      setOpen(false);
      setHighlightIndex(-1);
      setIsTyping(false);
    }
  };

  // Enter in the dropdown search: pick the highlighted row, else the option
  // with exactly the typed name, else add the typed text as a custom entry
  // (when allowed). Always swallowed so a surrounding <form> doesn't submit.
  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.stopPropagation();

    const match =
      filteredOptions[highlightIndex] ??
      findExactMatch(options, dropdownSearch, (o) => o.name);
    if (match) {
      selectOption(match.name);
    } else if (showAddOption) {
      selectOption(dropdownSearch.trim());
    }
  };

  /* -----------------------------
     Select option
  ----------------------------- */
  const selectOption = (name: string) => {
    // Block custom add if exceeds 50 characters
    if (customAddon && name.trim().length > 50) {
      toast.error("Custom option cannot exceed 50 characters");
      return;
    }

    // BLOCK FREE TEXT when customAddon is false (added 30th jan)
    if (!allowTyping) {
      const isValid = options.some(
        (o) => o.name.toLowerCase() === name.toLowerCase(),
      );

      if (!isValid) {
        setQuery(value);
      }
    }

    onChange(name);
    setQuery(name);
    setOpen(false);
    setHighlightIndex(-1);
    setIsTyping(false);
  };

  /* -----------------------------
     Clear input
  ----------------------------- */
  const clearValue = () => {
    setQuery("");
    onChange("");
    setOpen(false);
    setHighlightIndex(-1);
    setIsTyping(false);
    inputRef.current?.focus();
  };

  return (
    <div
      ref={containerRef}
      className="custom-dropdown-autocomplete relative"
      {...{ [LIST_OPEN_ATTR]: open ? "true" : undefined }}
    >
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder={placeholder}
          readOnly={!allowTyping}
          className={`w-full pl-6 pr-15 py-3 border-2 rounded-xl ${allowTyping ? "cursor-pointer" : ""} ${className}`}
          onChange={(e) => {
            if (!allowTyping) return;
            setQuery(e.target.value);
            onChange(e.target.value);
            setIsTyping(true);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            setIsTyping(false);
          }}
          onClick={() => {
            // Reopen on click even if input is already focused (e.g. after
            // clearValue() steals focus back from the X button — without this,
            // the next click on an already-focused input fires no `focus`
            // event and the dropdown stays closed).
            setOpen(true);
            setIsTyping(false);
          }}
          onPaste={(e) => {
            // For readOnly inputs (allowTyping=false), the browser blocks
            // paste outright. Intercept it so users can paste into the
            // dropdown search instead — works as a filter for fixed lists,
            // and as a custom-add seed when customAddon is enabled.
            if (allowTyping) return;
            e.preventDefault();
            const text = e.clipboardData.getData("text");
            if (!text) return;
            setOpen(true);
            setDropdownSearch(text.slice(0, 50));
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
        />

        {/* Dropdown Arrow */}
        <button
          type="button"
          className="autocomplete-arrow-btn absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
          onClick={() => setOpen(!open)}
          tabIndex={-1}
        >
          {open ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {/* Clear button */}
        {!open && query && (
          <button
            type="button"
            onClick={clearValue}
            className="autocomplete-arrow-btn absolute right-10 top-1/2 -translate-y-1/2 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ---------------- DROPDOWN ---------------- */}
      {open && (
        <ul
          ref={listRef}
          className={cn("absolute z-50 w-full bg-white border rounded-xl shadow-lg max-h-72 overflow-hidden dropdowm-select-bg", dropUp ? "bottom-full mb-1" : "mt-1", customClassDropdown)}
          // className={cn(
          //   "absolute z-50 mt-1 w-full bg-white border rounded-xl shadow-lg max-h-72 overflow-hidden dropdowm-select-bg",
          //   dropdownClassName,
          // )}
        >
          {/* SEARCH BAR INSIDE DROPDOWN */}
          {showDropdownSearch && (
            <div className="p-2 border-b">
              <input
                type="text"
                value={dropdownSearch}
                placeholder={dropdownSearchPlaceholder}
                className="w-full px-3 py-2 border rounded-lg text-sm multi-select-search-input outline-none"
                onChange={(e) => {
                  if (customAddon && e.target.value.length > 50) return;
                  setDropdownSearch(e.target.value);
                  // The rows change with the search, so an old highlight would
                  // make Enter pick a different row.
                  setHighlightIndex(-1);
                }}
                onKeyDown={handleSearchKeyDown}
              />

              {customAddon && dropdownSearch.length > 0 && (
                <p
                  className={`text-xs mt-1 text-right ${
                    dropdownSearch.length > 45
                      ? "text-red-400"
                      : "text-gray-400"
                  }`}
                >
                  {dropdownSearch.length}/50
                </p>
              )}
            </div>
          )}

          {/* <div className="max-h-22 overflow-y-auto"> */}
          <div
            className={cn("max-h-22 overflow-y-auto", dropdownClassName)}
            onScroll={handleListScroll}
          >
            {visibleOptions.map((option, index) => (
              <li
                key={option.id}
                onClick={() => selectOption(option.name)}
                className={`flex items-center gap-3 p-3 cursor-pointer transition
                ${
                  index === highlightIndex
                    ? "bg-[#20BDFF] text-white"
                    : "hover:bg-[#e0f2fe] dark:hover:bg-[#FFFFFF1A]"
                }
              `}
              >
                {option.icon && (
                  <span className="text-lg flex items-center">
                    {option.icon}
                  </span>
                )}

                {option.color && !option.icon && (
                  <span
                    className="w-4 h-4 rounded-full"
                    style={{ backgroundColor: option.color }}
                  />
                )}

                <span>{option.name}</span>
              </li>
            ))}

            {/* ADD NEW OPTION — mirrors the mobile app's custom-entry row:
                a circled "+" beside a two-line label (headline + hint). */}
            {showAddOption && (
              <li
                onClick={() => selectOption(dropdownSearch)}
                className={cn(
                  "flex items-center gap-3 px-4 py-3.5 cursor-pointer transition hover:bg-[#e0f2fe] dark:hover:bg-[#FFFFFF1A]",
                  filteredOptions.length > 0 &&
                    "border-t border-gray-200 dark:border-white/10",
                )}
              >
                <PlusCircle
                  className="w-6 h-6 shrink-0"
                  strokeWidth={1.5}
                  color={ADD_OPTION_ACCENT}
                />
                <span className="flex flex-col min-w-0">
                  <span
                    className="text-[15px] font-medium leading-snug"
                    style={{ color: ADD_OPTION_ACCENT }}
                  >
                    {filteredOptions.length > 0
                      ? `Add “${dropdownSearch}”`
                      : noResultsText}
                  </span>
                  <span className="text-[13px] leading-snug text-gray-500 dark:text-white/70 truncate">
                    Tap to add “{dropdownSearch}” as {addCustomLabel}
                  </span>
                </span>
              </li>
            )}

            {/* EMPTY STATE */}
            {filteredOptions.length === 0 && !showAddOption && (
              <li className="p-3 text-gray-500 dark:text-white text-center">{noResultsText}</li>
            )}
          </div>
        </ul>
      )}
    </div>
  );
}