import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";

export async function GET(
  req: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const origin = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") || new URL(req.url).origin;
  const callbackUrl = `${origin}/api/auth/oauth/${provider}/callback`;
  const state = crypto.randomBytes(16).toString("hex");

  let authUrl: string | null = null;

  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (clientId && clientSecret) {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: callbackUrl,
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account",
      });
      authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }
  } else if (provider === "facebook") {
    const clientId = process.env.FACEBOOK_CLIENT_ID?.trim();
    const clientSecret = process.env.FACEBOOK_CLIENT_SECRET?.trim();
    if (clientId && clientSecret) {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: callbackUrl,
        response_type: "code",
        scope: "email,public_profile",
        state,
      });
      authUrl = `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`;
    }
  }

  if (!authUrl) {
    return NextResponse.redirect(`${origin}/login?oauth_error=unconfigured`);
  }

  const cookieStore = await cookies();
  cookieStore.set("ig_oauth_state", `${provider}:${state}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });

  return NextResponse.redirect(authUrl);
}
