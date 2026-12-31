import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  addSavedAccountId,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";

async function generateUniqueUsername(raw: string): Promise<string> {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, 18);
  const base = clean.length >= 3 ? clean : `user_${crypto.randomBytes(3).toString("hex")}`;
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? base : `${base}_${crypto.randomInt(100, 9999)}`;
    const exists = await prisma.user.findUnique({
      where: { username: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return `user_${crypto.randomBytes(5).toString("hex")}`;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const reqUrl = new URL(req.url);
  const origin = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") || reqUrl.origin;
  const callbackUrl = `${origin}/api/auth/oauth/${provider}/callback`;

  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");
  const cookieStore = await cookies();
  const savedState = cookieStore.get("ig_oauth_state")?.value;

  // Clear state cookie immediately
  cookieStore.set("ig_oauth_state", "", { path: "/", maxAge: 0 });

  if (!code || !state || savedState !== `${provider}:${state}`) {
    return NextResponse.redirect(`${origin}/login?oauth_error=invalid_state`);
  }

  try {
    let email = "";
    let fullName = "";
    let avatarUrl = "";

    if (provider === "google") {
      const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) {
        return NextResponse.redirect(`${origin}/login?oauth_error=unconfigured`);
      }

      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: callbackUrl,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        return NextResponse.redirect(`${origin}/login?oauth_error=token_failed`);
      }
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return NextResponse.redirect(`${origin}/login?oauth_error=token_failed`);
      }

      const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!userRes.ok) {
        return NextResponse.redirect(`${origin}/login?oauth_error=profile_failed`);
      }
      const profile = (await userRes.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      email = (profile.email || "").trim().toLowerCase();
      fullName = (profile.name || "").trim();
      avatarUrl = (profile.picture || "").trim();
    } else if (provider === "facebook") {
      const clientId = process.env.FACEBOOK_CLIENT_ID?.trim();
      const clientSecret = process.env.FACEBOOK_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) {
        return NextResponse.redirect(`${origin}/login?oauth_error=unconfigured`);
      }

      const tokenParams = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        code,
      });
      const tokenRes = await fetch(
        `https://graph.facebook.com/v19.0/oauth/access_token?${tokenParams.toString()}`
      );
      if (!tokenRes.ok) {
        return NextResponse.redirect(`${origin}/login?oauth_error=token_failed`);
      }
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return NextResponse.redirect(`${origin}/login?oauth_error=token_failed`);
      }

      const userRes = await fetch(
        `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(
          tokenData.access_token
        )}`
      );
      if (!userRes.ok) {
        return NextResponse.redirect(`${origin}/login?oauth_error=profile_failed`);
      }
      const profile = (await userRes.json()) as {
        email?: string;
        name?: string;
        picture?: { data?: { url?: string } };
      };
      email = (profile.email || "").trim().toLowerCase();
      fullName = (profile.name || "").trim();
      avatarUrl = (profile.picture?.data?.url || "").trim();
    } else {
      return NextResponse.redirect(`${origin}/login?oauth_error=unsupported`);
    }

    if (!email) {
      return NextResponse.redirect(`${origin}/login?oauth_error=no_email`);
    }

    let user = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!user) {
      const username = await generateUniqueUsername(email.split("@")[0]);
      const randomHash = await hashPassword(crypto.randomBytes(24).toString("hex"));
      user = await prisma.user.create({
        data: {
          email,
          username,
          fullName: fullName || username,
          passwordHash: randomHash,
          avatarUrl: avatarUrl || "",
        },
        select: { id: true },
      });
    }

    await Promise.all([setSessionCookie(user.id), addSavedAccountId(user.id)]);
    return NextResponse.redirect(`${origin}/`);
  } catch (err) {
    console.error(`OAuth ${provider} callback error:`, err);
    return NextResponse.redirect(`${origin}/login?oauth_error=failed`);
  }
}
