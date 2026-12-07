import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { renderEmailTemplate } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/provider";

export const dynamic = "force-dynamic";

function verifyWebhookSecret(req: Request): boolean {
    const expected = process.env.NOTIFICATION_WEBHOOK_SECRET;
    if (!expected) return false;

    const headerSecret = req.headers.get("x-webhook-secret");
    const authHeader = req.headers.get("authorization");
    const bearerSecret = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : null;

    const provided = headerSecret || bearerSecret;
    if (!provided) return false;

    const expectedBuf = Buffer.from(expected);
    const providedBuf = Buffer.from(provided);
    if (expectedBuf.length !== providedBuf.length) return false;

    return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function POST(req: Request) {
    try {
        if (!verifyWebhookSecret(req)) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!supabaseUrl || !serviceRoleKey) {
            return NextResponse.json(
                { error: "Server Supabase credentials not configured" },
                { status: 500 }
            );
        }

        const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
        const body = await req.json();

        // Supports Supabase Database Webhook payload ({ type: 'INSERT', record: ... })
        const record = body?.record || body;
        if (!record?.user_id || !record?.type) {
            return NextResponse.json({ error: "Invalid notification payload" }, { status: 400 });
        }

        // 1. Fetch matching email template
        const { data: template, error: templateError } = await supabaseAdmin
            .from("email_templates")
            .select("*")
            .eq("slug", record.type)
            .maybeSingle();

        if (templateError) {
            console.error("Error fetching email template:", templateError);
            return NextResponse.json({ error: "Template lookup failed" }, { status: 500 });
        }

        if (!template || !template.is_enabled) {
            return NextResponse.json({ skipped: true, reason: "Template missing or disabled" });
        }

        // 2. Look up recipient's verified/registered email server-side
        const { data: profile } = await supabaseAdmin
            .from("profiles")
            .select("id, email, full_name, role")
            .eq("id", record.user_id)
            .maybeSingle();

        let recipientEmail = profile?.email || "";
        if (!recipientEmail) {
            const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(record.user_id);
            recipientEmail = authUser?.user?.email || "";
        }

        if (!recipientEmail) {
            return NextResponse.json({ skipped: true, reason: "Recipient has no email" });
        }

        // 3. Enforce role targeting (admin templates must only go to admin accounts)
        if (template.target_role === "admin" && profile?.role !== "admin") {
            await supabaseAdmin.from("email_logs").insert({
                notification_id: record.id || null,
                recipient_id: record.user_id,
                recipient_email: recipientEmail,
                template_slug: template.slug,
                subject: template.subject,
                status: "skipped",
                provider: "security-guard",
                error_message: "Blocked: admin template targeted non-admin user",
            });
            return NextResponse.json({ skipped: true, reason: "Role mismatch" }, { status: 403 });
        }

        // 4. Cooldown for rapid chat messages (5 minutes per recipient)
        if (record.type === "message_new") {
            const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
            const { count } = await supabaseAdmin
                .from("email_logs")
                .select("*", { count: "exact", head: true })
                .eq("recipient_id", record.user_id)
                .eq("template_slug", "message_new")
                .in("status", ["sent", "logged"])
                .gte("created_at", fiveMinutesAgo);

            if ((count || 0) > 0) {
                await supabaseAdmin.from("email_logs").insert({
                    notification_id: record.id || null,
                    recipient_id: record.user_id,
                    recipient_email: recipientEmail,
                    template_slug: template.slug,
                    subject: template.subject,
                    status: "skipped",
                    provider: "cooldown",
                    error_message: "Skipped due to 5-minute message email cooldown",
                });
                return NextResponse.json({ skipped: true, reason: "Message cooldown active" });
            }
        }

        // 5. Render template safely (HTML-escaped variables)
        const baseUrl =
            process.env.NEXT_PUBLIC_SITE_URL ||
            process.env.NEXT_PUBLIC_APP_URL ||
            "http://localhost:3000";
        const linkPath = record.link_url || "/auth/login";
        const loginUrl = linkPath.startsWith("http")
            ? linkPath
            : `${baseUrl.replace(/\/$/, "")}${linkPath.startsWith("/") ? "" : "/"}${linkPath}`;

        const meta = (record.metadata && typeof record.metadata === "object")
            ? record.metadata
            : {};

        const variables: Record<string, string | number | null | undefined> = {
            ...meta,
            recipient_name: profile?.full_name || "there",
            title: record.title || "",
            message: record.message || "",
            login_url: loginUrl,
        };

        const { subject, html } = renderEmailTemplate(template, variables);

        // 6. Dispatch via swappable provider (currently dry-run until launch)
        const sendResult = await sendEmail({
            to: recipientEmail,
            subject,
            html,
        });

        await supabaseAdmin.from("email_logs").insert({
            notification_id: record.id || null,
            recipient_id: record.user_id,
            recipient_email: recipientEmail,
            template_slug: template.slug,
            subject,
            status: sendResult.status,
            provider: sendResult.provider,
            error_message: sendResult.error || null,
            metadata: meta,
        });

        return NextResponse.json({
            ok: sendResult.ok,
            status: sendResult.status,
            provider: sendResult.provider,
        });
    } catch (error: any) {
        console.error("Notification webhook error:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
