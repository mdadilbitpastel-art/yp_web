
"use client";

import React, { useState } from "react";
import PhoneInput from "react-phone-number-input";
// import "react-phone-number-input/style.css";
import {
  isValidPhoneNumber,
  parsePhoneNumber,
  getCountries,
  getCountryCallingCode,
  type CountryCode,
} from "libphonenumber-js";

// True when the value holds only a country calling code and no national digits.
export const isCallingCodeOnly = (phoneValue: string): boolean => {
  try {
    const parsed = parsePhoneNumber(phoneValue);
    if (parsed) return parsed.nationalNumber.length === 0;
  } catch {
    // parsePhoneNumber throws for "+91"-style inputs that are too short to parse
  }
  // Fallback: "+" followed by at most 3 digits is just a calling code
  return /^\+\d{0,3}$/.test(phoneValue.replace(/\s/g, ""));
};

// Derive the country from a phone value so the correct flag is restored on
// re-mount (e.g. returning to the step). Handles full numbers and bare calling
// codes like "+688". Returns undefined when it can't be determined.
export const getCountryFromValue = (phoneValue: string): string | undefined => {
  if (!phoneValue) return undefined;
  try {
    const parsed = parsePhoneNumber(phoneValue);
    if (parsed?.country) return parsed.country;
  } catch {
    // Too short to parse as a full number — fall through to calling-code lookup.
  }
  const digits = phoneValue.replace(/[^\d]/g, "");
  if (!digits) return undefined;
  for (const country of getCountries()) {
    if (getCountryCallingCode(country) === digits) return country;
  }
  return undefined;
};

// `separateCallingCode` mode: the calling code ("+44") is shown as fixed text
// with a divider, and the <input> holds only the national number — so typing
// can never run into / over the code. The library renders our component in
// place of its <input>; the current code reaches it through this context.
const CallingCodeContext = React.createContext<string>("");

const InputWithCallingCode = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function InputWithCallingCode(props, ref) {
  const callingCode = React.useContext(CallingCodeContext);
  return (
    <>
      {callingCode && (
        <span className="PhoneInputCallingCode">+{callingCode}</span>
      )}
      <span className="PhoneInputCodeDivider" aria-hidden="true" />
      <input ref={ref} {...props} />
    </>
  );
});

interface PhoneInputWithIPProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  clearError?: () => void;
  onValidationChange?: (isValid: boolean) => void;
  onBlur?: () => void;
  placeholder?: string;
  /** Show "+code |" as fixed text before a national-number input (opt-in;
   *  only onboarding uses it). Default: code typed inside the input. */
  separateCallingCode?: boolean;
}

export default function PhoneInputWithIP({
  value,
  onChange,
  disabled = false,
  error,
  clearError,
  onValidationChange,
  onBlur,
  placeholder = "Mobile number (optional)",
  separateCallingCode = false,
}: PhoneInputWithIPProps) {
  // Default country is GB. When a value is pre-filled, the country (and its flag)
  // is derived from the value via defaultCountry, so returning to this field after
  // navigating away still shows the previously selected flag.
  const defaultCountry = "GB";
  const [selectedCountry, setSelectedCountry] = useState<string>(
    () => getCountryFromValue(value) || "GB",
  );
  const [validationError, setValidationError] = useState<string>("");

  // Validate phone number using libphonenumber-js
  const validatePhoneNumber = (phoneValue: string): string => {
    if (!phoneValue) {
      return ""; // Optional field
    }

    // After switching country the library resets the value to just the new
    // calling code (e.g. "+91"). Treat that as "nothing typed yet" so we don't
    // show an error before the user has entered any digits.
    if (isCallingCodeOnly(phoneValue)) {
      return "";
    }

    try {
      // Validate phone number format and length for all countries
      if (!isValidPhoneNumber(phoneValue)) {
        return "Please enter a valid phone number";
      }

      return ""; // Valid
    } catch (err) {
      return "Please enter a valid phone number";
    }
  };

  // Handle change
  const handleChange = (v: string | undefined) => {
    const newValue = v || "";
    onChange(newValue);

    // Validate
    const validationMsg = validatePhoneNumber(newValue);
    setValidationError(validationMsg);

    // Notify parent component if validation state changed
    if (onValidationChange) {
      onValidationChange(!validationMsg && newValue.length > 0);
    }

    // Clear external error
    if (clearError) clearError();
  };

  // Handle country change
  const handleCountryChange = (country: string | undefined) => {
    // The library emits `undefined` for the country when the number is erased
    // down to (or past) the country calling code in international mode. There is
    // no "International" option in this input, so keep the previously selected
    // country/flag instead of letting it fall back to the default.
    if (!country) return;
    setSelectedCountry(country);

    // Re-validate current phone number with new country
    if (value) {
      const validationMsg = validatePhoneNumber(value);
      setValidationError(validationMsg);

      if (onValidationChange) {
        onValidationChange(!validationMsg);
      }
    }
  };

  const displayError = error || validationError;

  const activeCountry =
    getCountryFromValue(value) || selectedCountry || defaultCountry;
  let callingCode = "";
  try {
    callingCode = getCountryCallingCode(activeCountry as CountryCode);
  } catch {
    callingCode = "";
  }

  return (
    <CallingCodeContext.Provider value={callingCode}>
      <PhoneInput
        // Separate mode: national input (code shown outside the input).
        international={!separateCallingCode}
        className={separateCallingCode ? "PhoneInput--separate-code" : undefined}
        inputComponent={separateCallingCode ? InputWithCallingCode : undefined}
        defaultCountry={activeCountry as any}
        addInternationalOption={false}
        onCountryChange={handleCountryChange}
        countryCallingCodeEditable={false}
        value={value}
        disabled={disabled}
        onChange={handleChange}
        onBlur={onBlur}
        placeholder={placeholder}
        autoComplete="tel"
        onKeyDown={(e: React.KeyboardEvent) => {
          const digitsOnly = value.replace(/\D/g, "");
          const allowedKeys = [
            "Backspace",
            "Delete",
            "ArrowLeft",
            "ArrowRight",
            "Tab",
          ];

          // Limit input to 15 digits max
          if (
            digitsOnly.length >= 15 &&
            !allowedKeys.includes(e.key) &&
            /^\d$/.test(e.key)
          ) {
            e.preventDefault();
          }
        }}
      />

      {displayError && (
        <p className="error-message">{displayError}</p>
      )}
    </CallingCodeContext.Provider>
  );
}