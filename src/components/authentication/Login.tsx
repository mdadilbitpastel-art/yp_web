"use client";
import React, { useState, useRef, useEffect, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import SignInGoogle from "./sign-in-google";
import SignInLinkedin from "./sign-in-linkedin";
import AuthBackground from "./AuthBackground";
import AuthCard from "./AuthCard";
import ToggleBtn from "./ToggelBtn";
import { toast } from "react-toastify";
import { blockIfOffline, showRequestError } from "@/lib/offlineToast";
import { Switch } from "@/components/ui/switch";
import Link from "next/link";
import { Eye, EyeOff, Info, LockKeyhole, Mail } from "lucide-react";

import Tooltip from "../commonUI/ToolTip";
import { appendCallbackUrl, readCallbackUrl } from "@/lib/callbackUrl";
import { getLoginOutcome } from "@/lib/loginOutcome";
import { isValidLoginEmail } from "@/lib/loginEmail";
import { savePendingContact } from "@/lib/pendingContact";
import { clearUserCache } from "@/lib/userCache";
import { useQueryClient } from "@tanstack/react-query";

// import PhoneInput, { parsePhoneNumber } from 'react-phone-number-input';

import PhoneInputWithIP from "../commonUI/PhoneInputWithIP";
import SignInApple from "./sign-in-apple";
import { da } from "date-fns/locale";

interface LoginData {
  email: string;
  phone: string;
  password: string;
}

interface LoginErrors {
  email?: string;
  phone?: string;
  contact?: string;
  password?: string;
}



export default function LoginPage() {
  const PASSWORD_RULES = [
    "At least 8 characters",
    "At least one uppercase letter (A-Z)",
    "At least one lowercase letter (a-z)",
    "At least one number (0-9)",
    "At least one special character (@$!%*?&#^)",
  ];

  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [isPhoneValid, setIsPhoneValid] = useState(true);
  const [formError, setFormError] = useState("");

  const [loginData, setLoginData] = useState<LoginData>({
    email: "",
    phone: "",
    password: "",
  });

  const [useEmail, setUseEmail] = useState(true); // true = Email, false = Phone

  const [defaultCountry, setDefaultCountry] = useState<string>("GB");

  const [isLoading, setIsLoading] = useState(false);

  const [errors, setErrors] = useState<LoginErrors>({});

  const [showPassword, setShowPassword] = useState(false);

  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const callbackUrl = readCallbackUrl(searchParams);

  const detectionActive = useRef(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setLoginData((prev) => ({
      ...prev,
      [name]: value,
    }));
    if (errors[name as keyof LoginErrors]) {
      setErrors((prev) => ({
        ...prev,
        [name]: "",
      }));
    }
  };

  // const validateForm = (): boolean => {
  //   const newErrors: LoginErrors = {};

  //   const rawEmail = loginData.email.trim(); // keep raw
  //   const email = rawEmail.toLowerCase(); // for regex structure match

  //   // Either email or phone must be provided
  //   if (!loginData.email.trim() && !loginData.phone.trim()) {
  //     newErrors.contact = "Please provide either an email or phone number";
  //   }

  //   // domain cannot contain uppercase letters after "."
  //   const domain = rawEmail.split("@")[1] || "";
  //   if (/[A-Z]/.test(domain)) {
  //     newErrors.email = "Email domain must be lowercase";
  //   }

  //   // structure must be valid
  //   if (
  //     rawEmail &&
  //     !/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,3}(\.[a-z]{2,3})?$/.test(email)
  //   ) {
  //     newErrors.email = "Please enter a valid email address";
  //   }

  //   if (loginData.phone.trim()) {
  //     const phone = loginData.phone.trim();

  //     // Country code only, no phone number
  //     // if (/^\(\+[0-9]{1,3}\)$/.test(phone)) {
  //     //   newErrors.phone =
  //     //     "Please enter the phone number after the country code";
  //     // }

  //     // // Full phone number pattern
  //     // else {
  //     //   const phoneRegex = /^\(\+[0-9]{1,3}\)[0-9\s]{7,15}$/;

  //     //   if (!phoneRegex.test(phone)) {
  //     //     newErrors.phone = "Phone must be in format: (+<code>)<number>";
  //     //   }
  //     // }
  //   }

  //   const strongPasswordRegex =
  //     /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[@$!%*?&#^()\-_=+{}[\]|\\;:'",.<>/]).{8,}$/;

  //   if (!loginData.password?.trim()) {
  //     newErrors.password = "Password is required";
  //   } else if (!strongPasswordRegex.test(loginData.password)) {
  //     newErrors.password =
  //       "Password must be 8+ characters with uppercase, lowercase, number & special character";
  //   }

  //   setErrors(newErrors);
  //   return Object.keys(newErrors).length === 0;
  // };

  const validateForm = (): boolean => {
    const newErrors: LoginErrors = {};

    /* ---------- EMAIL MODE ---------- */
    if (useEmail) {
      const rawEmail = loginData.email.trim();
      const email = rawEmail.toLowerCase();

      if (!rawEmail) {
        newErrors.email = "Email is required";
      } else {
        const domain = rawEmail.split("@")[1] || "";

        if (/[A-Z]/.test(domain)) {
          newErrors.email = "Email domain must be lowercase";
        } else if (!isValidLoginEmail(email)) {
          newErrors.email = "Please enter a valid email address";
        }
      }
    }

    /* ---------- PHONE MODE ---------- */
    if (!useEmail) {
      if (!loginData.phone.trim()) {
        newErrors.phone = "Phone number is required";
      } else if (!isPhoneValid) {
        newErrors.phone = "Please enter a valid phone number";
      }
    }

    /* ---------- PASSWORD ---------- */
    const strongPasswordRegex =
      /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[@$!%*?&#^()\-_=+{}[\]|\\;:'",.<>/]).{8,}$/;

    if (!loginData.password.trim()) {
      newErrors.password = "Password is required";
    } else if (!strongPasswordRegex.test(loginData.password)) {
      newErrors.password =
        "Password must be 8+ characters with uppercase, lowercase, number & special character";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSendOtp = async () => {
    // // At least one required
    // if (!email && !phone) {
    //   setFormError("Email or phone number is required");
    //   return;
    // }

    // // If phone exists → must be valid
    // if (phone && !isPhoneValid) {
    //   setFormError("Please enter a valid phone number");
    //   return;
    // }

    // // If email exists → validate email
    // if (email && !/^\S+@\S+\.\S+$/.test(email)) {
    //   setFormError("Please enter a valid email address");
    //   return;
    // }

    if (validateForm()) {
      // Offline: nothing is sent and the typed details stay in the form.
      if (blockIfOffline()) return;

      setIsLoading(true);
      // console.log(
        // "Sending OTP to:",
        // loginData.email || loginData.phone,
        // loginData.password
      // );
      // console.log("Login data:", loginData);

      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/login`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(loginData),
          }
        );

        const data = await res.json();
        // console.log("Login API response:", data);

        if (!res.ok) {
          setIsLoading(false);
          // The typed details stay, so a typo can be corrected.
          showRequestError(null, data?.message || "Unable to log in. Please try again.");
          return;
        }

        const outcome = getLoginOutcome(data);

        const isProfileCompleted = data?.data?.user?.profile_completion_status;

        // Logged in (tokens issued) → go directly to home or onboarding
        if (outcome === "complete") {
          // The button stays disabled while the next page loads, so a second
          // click can't start another login.
          toast.success("Login successful!");
          // Whoever used this tab before (their session may have just expired)
          // must not leave data behind: this is no page reload.
          clearUserCache(queryClient);
          // The API may send "1" or 1 (the login route accepts both).
          if (String(isProfileCompleted) === "1") {
            router.replace(callbackUrl ?? "/home");
          } else {
            router.replace("/onboarding");
          }
          return;
        }

        // Only open the OTP page when the backend actually asked for a code.
        if (outcome !== "otp_required") {
          setIsLoading(false);
          toast.error("Unable to log in. Please try again.");
          return;
        }

        savePendingContact("verify", {
          email: loginData.email.trim() || undefined,
          phone: loginData.phone.trim() || undefined,
          userId: data?.data?.user?.id,
        });
        const params = new URLSearchParams({ purpose: "TWO_FACTOR" });
        appendCallbackUrl(params, callbackUrl);

        toast.success(
          "Verification code sent successfully"
        );

        router.replace(`/auth/verify?${params.toString()}`);
        // setLoginData({ email: "", phone: "", password: "" });
      } catch (error) {
        setIsLoading(false);
        showRequestError(error, "Network error. Please try again.");
        console.error("Error during login API call:", error);
      }
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setLoginData((prev) => ({ ...prev, [field]: value }));

    if (value.trim() !== "" && errors[field as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [field]: false }));
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    handleSendOtp();
  };

  return (
    // noValidate: our own messages show for every bad email, not the browser's.
    // method="post": Enter pressed before the page's JavaScript has loaded makes
    // the browser submit the form itself; its default (GET) would put the
    // password in the address bar, the history and the server logs.
    <form method="post" onSubmit={handleFormSubmit} noValidate>
    {/* // <AuthBackground>
    //   <AuthCard> */}
        {/* <div className="form-title-area">
          <h1 className="form-title">
            <span className="title-large">YOUNG</span>
            <span className="title-small">PRO</span>
          </h1>
          <h4 className="form-subtitle mt-[34px] mb-6">Welcome Back</h4>
        </div> */}

        {/* <ToggleBtn isLogin={isLogin} setIsLogin={setIsLogin} /> */}

        {/* <div className="flex items-center justify-center gap-3 mb-4">
          <span
            className={`text-white ${!useEmail ? "opacity-100" : "opacity-50"}`}
          >
            Phone
          </span>

          <Switch
            checked={useEmail}
            onCheckedChange={(checked) => {
              setUseEmail(checked);

              // Clear opposite field + errors
              setLoginData((prev) => ({
                ...prev,
                email: checked ? prev.email : "",
                phone: checked ? "" : prev.phone,
              }));

              setErrors({});
            }}
          />

          <span
            className={`text-white ${useEmail ? "opacity-100" : "opacity-50"}`}
          >
            Email
          </span>
        </div> */}

        <div className="lg:space-y-[15px] space-y-2.5 form-area">
          <div className="form-input-custom">
            <div className="relative">
              <div className="icon-input text-white">
                <Mail size={18} />
              </div>
              <input
                type="email"
                name="email"
                autoComplete="username"
                value={loginData.email}
                onChange={handleChange}
                disabled={loginData.phone.length > 0}
                className={`w-full pl-11 pr-10 py-3 border-2 rounded-xl 
                      ${loginData.phone ? "cursor-not-allowed opacity-50" : ""} 
                      ${errors.email ? "border-red-500" : "border-transparent"}
                    `}
                placeholder="Email"
              />
              {errors.email && (
                <p className="text-red-500 text-sm mt-1">{errors.email}</p>
              )}
            </div>
          </div>

          <div className="form-input-custom">
            <div className="relative">
              <div className="icon-input text-white"
            
              >
                  <LockKeyhole size={18}/>
                {/* <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 48 48"
                  className="text-white"
                >
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M24 25.28a3.26 3.26 0 0 0-1.64 6.07V36h3.32v-4.65a3.28 3.28 0 0 0 1.61-2.8v0A3.27 3.27 0 0 0 24 25.28"
                    strokeWidth="1"
                  />
                  <rect
                    width="33.23"
                    height="25.73"
                    x="7.38"
                    y="17.77"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    rx="4.32"
                    strokeWidth="1"
                  />
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M13.35 17.77v-2.61a10.66 10.66 0 0 1 21.32 0v2.61"
                    strokeWidth="1"
                  />
                </svg> */}
              </div>
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={loginData.password}
                onChange={handleChange}
                className={`w-full pl-11 pr-10 py-3 border-2 rounded-xl transition-all
                  ${errors.password ? "border-red-500" : "border-transparent"}`}
                placeholder="Password"
              />

              {/* Eye Button */}
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white hover:text-gray-200 transition cursor-pointer"
              >
                {showPassword ? (
                  // Eye Off Icon
                  <Eye size={20} />
                ) : (
                  // Eye Icon
                  <EyeOff size={20} />
                )}
              </button>

              {/* <Tooltip
                position="top"
                content={
                  <div>
                    <p className="font-semibold mb-1">Password must contain:</p>
                    <ul className="list-disc list-inside space-y-1">
                      {PASSWORD_RULES.map((rule) => (
                        <li key={rule}>{rule}</li>
                      ))}
                    </ul>
                  </div>
                }
              >
                <button
                  type="button"
                  tabIndex={0}
                  className="absolute right-10 top-[-5px] -translate-y-1/2 text-gray-400 hover:text-gray-200"
                >
                  <Info size={20} />
                </button>
              </Tooltip> */}
            </div>
            {errors.password && (
              <p className="text-red-500 text-sm mt-1">{errors.password}</p>
            )}
          </div>

          <div className="text-right mt-2 having-account-text">
            <Link
              href="/auth/forgot-password"
              className="text-sm text-white hover:text-indigo-300 hover:underline transition"
            >
              Forgot Password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className={`btn-gradient w-full cursor-pointer mt-5 flex items-center justify-center ${
              isLoading ? " opacity-50 cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            {isLoading ? (
              <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin relative z-10" />
            ) : (
              "Log in"
            )}
          </button>
        </div>
        {/* <div className="social-login-area">
          <p className="text-normal mb-[30px] text-center">or continue with</p>
          <div className="social-login-wrapper ">
            <div className="social-media-btn gradient-border-btn">
              <SignInGoogle />
            </div>
            <div className="social-media-btn">
              <SignInApple />
            </div>
            <div className="social-media-btn">
              <SignInLinkedin />
            </div>
            
        
          </div>
        </div> */}

        {/* <p className="text-center having-account-text">
          Don't have an account?{" "}
          <Link href="/auth/signup" className="font-semibold hover:underline">
            Sign up
          </Link>
          <button
            onClick={() => setIsLogin(false)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Sign up
          </button>
        </p> */}
      {/* </AuthCard>
    </AuthBackground> */}
    </form>
  );
}