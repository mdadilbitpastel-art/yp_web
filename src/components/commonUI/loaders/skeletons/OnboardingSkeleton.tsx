"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useTheme } from "@/context/ThemeContext";

// Placeholder for the onboarding stepper while the page is still deciding
// what to show (tab guard, session, user profile). Used only by
// src/app/(pages)/onboarding/page.tsx, inside <AuthCard className="onboarding-card">.
//
// The card has no fixed width — it sizes to its content (on tablet/desktop
// the three step pills set it; on phones the card is full width). So this
// reuses the real form's layout classes (form-onbording, onb-app-header,
// social-login-wrapper/social-media-btn, onb-app-body, form-area,
// onb-desktop-only/onb-mobile-only) to get exactly the same card width at
// every breakpoint, and the form replaces it without a jump.
export default function OnboardingSkeleton() {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  // The shared Skeleton's `bg-accent` is too faint on the auth card, so use
  // a theme-aware tint instead (the card is white in light, dark glass in dark).
  const tint = { backgroundColor: isLight ? "rgba(4, 15, 31, 0.08)" : "rgba(255, 255, 255, 0.10)" };
  const pill = { ...tint, borderRadius: 80 };
  // Phones: placeholders sitting on the gradient header (same in both themes).
  const onHeader = { backgroundColor: "rgba(255, 255, 255, 0.25)", borderRadius: 20 };

  // 48px fields on phones (app look), 40px on tablet/desktop — like the form.
  const field = (key?: number) => <Skeleton key={key} className="w-full h-12 md:h-10" style={pill} />;

  return (
    <div className="form-onbording" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading your profile setup…</span>

      <div className="onb-app-header">
        {/* Tablet/desktop: logo, like the form. */}
        <div className="form-title-area onb-desktop-only">
          <h1 className="form-title">
            <span className="title-large">YOUNG</span>
            <span className="title-small">PRO</span>
          </h1>
        </div>

        {/* Phones: step title row + step pills on the gradient header. */}
        <div className="onb-app-header-row onb-mobile-only">
          <span className="onb-app-back" aria-hidden="true" />
          <Skeleton className="h-6 w-40" style={onHeader} />
          <span className="onb-app-back" aria-hidden="true" />
        </div>
        <div className="onb-app-tabs onb-mobile-only">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="flex-1" style={{ ...onHeader, height: 32 }} />
          ))}
        </div>

        {/* Tablet/desktop step pills: same boxes as the real pills, so the
            card gets the same width. */}
        <div className="social-login-wrapper my-6 onb-desktop-only">
          {[0, 1, 2].map((i) => (
            // Same classes as the real pills (sets 129px/40px and the
            // responsive widths); their border/background is switched off.
            <div
              key={i}
              className="social-media-btn btn-borderd-normal"
              style={{ border: "none", background: "transparent", backdropFilter: "none" }}
            >
              <Skeleton className="w-full h-full" style={pill} />
            </div>
          ))}
        </div>

        {/* Progress bar + "% completed" */}
        <div className="onb-app-progress">
          <div className="onb-desktop-only">
            <Skeleton className="w-full h-2" style={pill} />
            <div className="flex justify-end mt-2.5">
              <Skeleton className="h-4 w-28" style={tint} />
            </div>
          </div>
          <div className="onb-mobile-only">
            <Skeleton className="w-full" style={{ ...onHeader, height: 6, marginBottom: 13 }} />
            <div className="flex justify-end">
              <Skeleton className="w-24" style={{ ...onHeader, height: 17 }} />
            </div>
          </div>
        </div>
      </div>

      <div className="onb-app-body">
        {/* "About You" heading (tablet/desktop) + subtitle */}
        <div className="flex justify-center mt-2.5 onb-desktop-only">
          <Skeleton className="h-7 w-44" style={tint} />
        </div>
        <div className="form-details-text flex justify-center">
          <Skeleton className="h-5 w-3/4 max-w-[340px]" style={tint} />
        </div>

        {/* Fields: names pair, email, phone, location, DOB/Gender pair */}
        <div className="lg:space-y-[15px] space-y-2.5 form-area mt-4">
          <div className="grid grid-cols-2 gap-2.5">{[0, 1].map(field)}</div>
          {[0, 1, 2].map(field)}
          <div className="grid grid-cols-2 gap-2.5">{[0, 1].map(field)}</div>
        </div>

        {/* Save & Continue */}
        <div className="flex justify-between items-center form-area gap-2.5 onboarding-nav">
          <Skeleton className="w-full h-12 md:h-10 mt-5" style={pill} />
        </div>
      </div>
    </div>
  );
}
