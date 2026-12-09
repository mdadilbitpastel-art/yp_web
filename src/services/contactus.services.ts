export interface ContactUsPayload {
  first_name: string;
  last_name: string;
  email: string;
  phone_no: string;
  message: string;
  // Optional media attachments (images/videos). Sent as multipart under the
  // key "media" — one entry per file (the key repeats for multiple files).
  media?: File[];
}

export const submitContactUs = async (payload: ContactUsPayload) => {
  // Multipart FormData so the (optional) media files ride along with the text
  // fields. Do NOT set Content-Type — the browser adds the multipart boundary.
  const formData = new FormData();
  formData.append("first_name", payload.first_name);
  formData.append("last_name", payload.last_name);
  formData.append("email", payload.email);
  formData.append("phone_no", payload.phone_no);
  formData.append("message", payload.message);
  (payload.media || []).forEach((file) => formData.append("media", file));

  const res = await fetch("/api/contact-us-api", {
    method: "POST",
    body: formData,
  });

  const data = await res.json();

  if (!res.ok || data.status !== "OK") {
    throw new Error(data?.message || "Failed to send message");
  }

  return data;
};
