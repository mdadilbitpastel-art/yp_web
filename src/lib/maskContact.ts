// Partly hides the email / phone a code was sent to (Verify Code and Reset
// Password pages). The values come from the URL, so nothing about their shape
// can be assumed: a name shorter than 3 characters used to crash the page.

export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "contact"; // read as "sent on your contact"
  const name = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const extension = dot >= 0 ? domain.slice(dot) : "";

  // Short names show one character, so the whole name is never revealed.
  const visible = name.length > 3 ? 3 : 1;
  return `${name.slice(0, visible)}${"*".repeat(name.length - visible)}${extension}`;
}

export function maskPhone(phone: string): string {
  return `****${phone.slice(-4)}`;
}
