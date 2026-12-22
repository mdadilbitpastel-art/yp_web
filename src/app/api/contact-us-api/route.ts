import { NextRequest, NextResponse } from "next/server";
const BACKEND_URL = process.env.BACKEND_URL!;

export async function POST(req: NextRequest) {
  try {
    // Multipart: the form sends text fields + optional media files. Parse the
    // incoming FormData and re-forward it as-is so the media files (under the
    // "media" key) reach the backend intact.
    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { status: "ERROR", message: "Invalid form submission" },
        { status: 400 }
      );
    }

    // Validate required text fields. phone_no is OPTIONAL — it is forwarded
    // as-is (may be empty) and is intentionally not part of this check.
    const first_name = formData.get("first_name");
    const last_name = formData.get("last_name");
    const email = formData.get("email");
    const message = formData.get("message");
    if (!first_name || !last_name || !email || !message) {
      return NextResponse.json(
        { status: "ERROR", message: "All fields are required" },
        { status: 400 }
      );
    }

    const backendRes = await fetch(
      `${BACKEND_URL}/api/web/user/contact-us`,
      {
        method: "POST",
        // No Content-Type header — passing FormData lets fetch set the
        // multipart boundary automatically.
        body: formData,
        cache: "no-store",
      }
    );

    const data = await backendRes.json().catch(() => ({}));

    // Handle backend error
    if (!backendRes.ok) {
      return NextResponse.json(
        {
          status: "ERROR",
          message: data?.message || "Failed to submit contact form",
        },
        { status: backendRes.status }
      );
    }

    // Success response
    return NextResponse.json(
      {
        status: "OK",
        data,
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("Contact us proxy error:", err);

    return NextResponse.json(
      {
        status: "ERROR",
        message: err?.message || "Internal server error",
      },
      { status: 500 }
    );
  }
}