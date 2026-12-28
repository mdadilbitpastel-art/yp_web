"use client";
import React, { useEffect, useRef, useState } from "react";
import AuthBackground from "./AuthBackground";
import AuthCard from "./AuthCard";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "react-toastify";
import { blockIfOffline, notifyIfNetworkError, showRequestError } from "@/lib/offlineToast";
import { resendOtp } from "@/services/auth.services";
import { appendCallbackUrl, readCallbackUrl } from "@/lib/callbackUrl";
import { maskEmail, maskPhone } from "@/lib/maskContact";
import { clearPendingContact } from "@/lib/pendingContact";
import { usePendingContact } from "@/app/hooks/usePendingContact";
import { useTheme } from "@/context/ThemeContext";
import { ArrowLeft } from "lucide-react";

// How long a login code step lasts: same as the `otp_pending` cookie set by
// /api/auth/login.
const LOGIN_CODE_LIFETIME_MS = 10 * 60 * 1000;

export default function OtpVerificationPage() {
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendTimer, setResendTimer] = useState(90);

  // When the current code was sent (page opened, or last resend).
  const codeSentAtRef = useRef(0);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  const purpose = searchParams.get("purpose"); // SIGNUP | TWO_FACTOR

  // The screen that sent the code: Sign up for SIGNUP, Log in for anything else.
  // The /auth page opens the matching tab from `?tab=`; callbackUrl is kept.
  const backToSignup = purpose === "SIGNUP";
  const startParams = new URLSearchParams({
    tab: backToSignup ? "signup" : "login",
  });
  appendCallbackUrl(startParams, readCallbackUrl(searchParams));
  const startUrl = `/auth?${startParams.toString()}`;

  const contact = usePendingContact("verify", startUrl);

  useEffect(() => {
    codeSentAtRef.current = Date.now();
    const firstInput = document.getElementById(
      "otp-0"
    ) as HTMLInputElement | null;
    firstInput?.focus();
  }, []);

  // Countdown effect for resend timer
  useEffect(() => {
    if (resendTimer <= 0) {
      setIsResending(false);
      return;
    }
    setIsResending(true);
    const t = setInterval(() => {
      setResendTimer((s) => {
        if (s <= 1) {
          clearInterval(t);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [resendTimer]);

  // Final masked contact info
  // Read as "sent on your <contact>".
  let maskedContact = "contact";

  if (contact?.email) {
    maskedContact = maskEmail(contact.email);
  } else if (contact?.phone) {
    maskedContact = maskPhone(contact.phone);
  }

  const focusInput = (index: number) => {
    const input = document.getElementById(
      `otp-${index}`
    ) as HTMLInputElement | null;
    input?.focus();
    // Select the digit so the next keystroke replaces it instead of being
    // swallowed by maxLength when the box is already filled.
    input?.select();
  };

  const handleOtpChange = (index: number, value: string) => {
    // A filled box can briefly hold 2 chars, so keep only the last digit typed
    const digit = value.replace(/\D/g, "").slice(-1);
    if (value && !digit) return;
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
    // Auto-focus next input
    if (digit && index < 5) {
      focusInput(index + 1);
    }
  };

  const handleOtpKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    switch (e.key) {
      // Single-char inputs never move the caret, so drive focus manually
      case "ArrowLeft":
        e.preventDefault();
        if (index > 0) focusInput(index - 1);
        break;
      case "ArrowRight":
        e.preventDefault();
        if (index < 5) focusInput(index + 1);
        break;
      case "ArrowUp":
      case "Home":
        e.preventDefault();
        focusInput(0);
        break;
      case "ArrowDown":
      case "End":
        e.preventDefault();
        focusInput(5);
        break;
      case "Backspace":
        if (!otp[index] && index > 0) {
          e.preventDefault();
          const newOtp = [...otp];
          newOtp[index - 1] = "";
          setOtp(newOtp);
          focusInput(index - 1);
        }
        break;
      default:
        break;
    }
  };

  const handleVerifyOtp = async () => {
    try {
      const otpValue = otp.join("");
      if (otpValue.length === 6) {
        // Offline: keep the typed code so it can be submitted again.
        if (blockIfOffline()) return;

        setLoading(true);

        // Here you would verify OTP with backend
        // console.log("Verifying OTP:", otpValue);
        const payload: any = { otp: otp.join("") };

        if (contact?.userId) payload.user_id = contact.userId;
        if (purpose) payload.purpose = purpose;

        // console.log("Verification payload", payload);

        const res = await fetch(`/api/auth/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        // console.log("OTP Verification API response:", data);

        const userInfo = data?.data?.user;
        // console.log("User information >>>>>", userInfo);
        await fetch(`/api/auth/set-user-cookie`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: userInfo }),
        });

        // A login left on this page too long: another code from the same email
        // can't work any more, so go back to Log in instead of repeating
        // "invalid or expired". (Sign up has no login to return to.)
        if (
          res.status >= 400 &&
          res.status < 500 &&
          purpose === "TWO_FACTOR" &&
          Date.now() - codeSentAtRef.current > LOGIN_CODE_LIFETIME_MS
        ) {
          toast.error("Your verification code has expired. Please log in again.");
          handleBack();
          return;
        }

        if (!res.ok) {
          // toast.error(data?.message || "The OTP is invalid or has expired");
          showRequestError(null, "The OTP is invalid or has expired");
          setOtp(["", "", "", "", "", ""]);
          setLoading(false);
          return;
        }

        clearPendingContact("verify");

        const profile_completion_status = userInfo?.profile_completion_status;

        if (profile_completion_status === "0") {
          toast.success(
            data?.data?.message || "Verification code verified! Redirecting to onboarding..."
          );
          setLoading(false);
          window.location.replace("/onboarding");
          return;
        }

        // Prefer the deep-link the user originally tried to reach (e.g. an
        // email "accept connection" URL) so they land back on that page.
        const callbackUrl = readCallbackUrl(searchParams);

        // redirect to dashboard
        toast.success("Verification code verified successfully! Redirecting to home...");
        setLoading(false);
        window.location.replace(callbackUrl ?? "/home");
      }
    } catch (error) {
      console.error("Verification code verification error:", error);
      if (notifyIfNetworkError(error)) return;
      toast.error(
        "An error occurred during verification code verification. Please try again."
      );
      setOtp(["", "", "", "", "", ""]);
      setLoading(false);
    } finally {
      setLoading(false);
    }
  };

  // Handles pasting a full OTP (6 digits)
  const handleOtpPaste = (
    index: number,
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData("text").trim();

    // Accept only digits and 6-length OTP
    if (!/^\d{6}$/.test(pasteData)) return;

    const otpArray = pasteData.split("");

    setOtp(otpArray);

    // Move focus to the last input
    focusInput(5);
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (isResending || resendTimer > 0) return;

    const identifier = contact?.email ? "email" : "phone";
    const value = contact?.email || contact?.phone;

    if (!value) {
      toast.error("Contact information not found. Cannot resend verification code.");
      return;
    }

    try {
      setIsResending(true);

      const res = await resendOtp(
        purpose === "SIGNUP" ? "SIGNUP" : "TWO_FACTOR",
        identifier,
        value,
        contact?.userId
      );

      // console.log("Resend Verification Code Response:", res);

      if (!res || res.status === "ERROR") {
        showRequestError(null, res?.message || "Failed to resend verification code");
        setIsResending(false);
        return;
      }

      // Success UI behavior
      setOtp(["", "", "", "", "", ""]);
      document.getElementById("otp-0")?.focus();
      setResendTimer(90);
      codeSentAtRef.current = Date.now();
      toast.success(res?.message || "Verification code resent successfully");
    } catch (error: any) {
      console.error("Resend Verification Code Error:", error);
      showRequestError(error, error.message || "Unexpected error occurred");
      setIsResending(false);
    }
  };

  // Back arrow. Login and Sign up both `router.replace` here, so browser history
  // can't be used.
  const handleBack = () => router.push(startUrl);

  const otpValue = otp.join("");
  const isOtpComplete = otpValue.length === 6;

  return (
    <AuthBackground>
      <AuthCard className="auth-code">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isOtpComplete || loading) return;
            handleVerifyOtp();
          }}
        >
        {/* Top-left of the card (.content-signup-card is position: relative) */}
        <button
          type="button"
          onClick={handleBack}
          disabled={loading}
          aria-label={backToSignup ? "Back to Sign up" : "Back to Login"}
          title={backToSignup ? "Back to Sign up" : "Back to Login"}
          className="absolute top-3 left-3 sm:top-5 sm:left-5 z-10 flex items-center justify-center w-10 h-10 rounded-full cursor-pointer transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#356FEE] disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ color: isLight ? "#040F1F" : "#FFFFFF" }}
        >
          <ArrowLeft size={22} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <div className="form-title-area">
          <h1 className="form-title">
            <span className="title-large">YOUNG</span>
            <span className="title-small">PRO</span>
          </h1>
          <h4 className="form-subtitle mt-[100px] mb-6 verification-subtitle">
            Verify Code
          </h4>
        </div>
        <p className="text-normal text-center ">
          Please enter a six digit code sent on your{" "}
          <strong>{maskedContact}</strong> for verification
        </p>
        <div className="max-w-[588px] mt-[100px] auth-code-boxes">
          <div className="flex justify-center gap-2">
            {otp.map((digit, index) => (
              <input
                key={index}
                id={`otp-${index}`}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleOtpChange(index, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(index, e)}
                onPaste={(e) => handleOtpPaste(index, e)}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.currentTarget.select()}
                className="otp-form-input"
              />
            ))}
          </div>
        </div>
        <div className="lg:space-y-[15px] space-y-2.5 form-area ">
          {/* OTP Input */}
          {/* Info Text */}
          {/* <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded">
            <p className="text-blue-700 text-sm">
              <strong>Tip:</strong> Check your spam folder if you don't see the code in your inbox.
            </p>
          </div> */}
          {/* Resend OTP */}
          <p className="text-center having-account-text pt-4">
            Didn't receive the code?{" "}
            <button
              type="button"
              onClick={handleResendOtp}
              className="font-semibold hover:underline cursor-pointer"
            >
              {resendTimer > 0 ? `Resend in ${resendTimer}s` : "Resend OTP"}
            </button>
          </p>
          {/* Verify Button */}
          <button
            type="submit"
            disabled={!isOtpComplete}
            className={`btn-gradient w-full  verified-btn flex items-center justify-center 
              ${
                isOtpComplete
                  ? "btn-gradient opacity-100 cursor-pointer"
                  : "btn-disabled opacity-50 cursor-not-allowed"
              }
              ${loading ? "disabled cursor-not-allowed" : "cursor-pointer"}
            `}
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin relative z-10" />
            ) : (
              "Verify Code"
            )}
          </button>
        </div>
        </form>
      </AuthCard>
    </AuthBackground>
  );
}
