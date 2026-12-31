import { NextResponse } from "next/server";

export async function GET() {
  const google = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const facebook = Boolean(
    process.env.FACEBOOK_CLIENT_ID?.trim() && process.env.FACEBOOK_CLIENT_SECRET?.trim()
  );
  const emailOtp = Boolean(process.env.RESEND_API_KEY?.trim());

  return NextResponse.json({
    emailOtp,
    google,
    facebook,
  });
}
