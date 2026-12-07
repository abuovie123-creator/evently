/**
 * Swappable Email Provider Adapter.
 *
 * Currently defaults to "dry-run" mode so the full notification + template
 * workflow can be built, tested, and verified without external credentials.
 *
 * When ready for public launch, set EMAIL_PROVIDER (e.g. "resend" or "smtp")
 * and implement that branch in sendEmail() without touching any callers.
 */

export interface EmailPayload {
    to: string;
    subject: string;
    html: string;
    text?: string;
}

export interface EmailSendResult {
    ok: boolean;
    provider: string;
    status: "logged" | "sent" | "failed";
    error?: string;
}

export async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
    const provider = (process.env.EMAIL_PROVIDER || "dry-run").toLowerCase();

    if (provider === "dry-run" || provider === "mock") {
        console.info(
            `[Email dry-run] To: ${payload.to} | Subject: ${payload.subject}`
        );
        return {
            ok: true,
            provider: "dry-run",
            status: "logged",
        };
    }

    // Future provider branches (Resend, SMTP/Nodemailer, Postmark, etc.)
    // will be added here at launch time.
    return {
        ok: false,
        provider,
        status: "failed",
        error: `Email provider "${provider}" is not configured yet.`,
    };
}
