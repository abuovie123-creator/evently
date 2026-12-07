/**
 * Safe email template rendering utilities.
 * Escapes user-supplied values before injecting into HTML templates
 * to prevent HTML/XSS injection in notification emails.
 */

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function sanitizeSubject(subject: string): string {
    // Strip CR/LF to prevent email header injection
    return subject.replace(/[\r\n]+/g, " ").trim();
}

export function renderTemplateString(
    template: string,
    variables: Record<string, string | number | null | undefined>,
    options: { escapeValues?: boolean } = {}
): string {
    const { escapeValues = true } = options;

    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
        const raw = variables[key];
        if (raw === null || raw === undefined) return "";
        const str = String(raw);
        return escapeValues ? escapeHtml(str) : str;
    });
}

export function renderEmailTemplate(
    template: { subject: string; body_html: string },
    variables: Record<string, string | number | null | undefined>
): { subject: string; html: string } {
    const subject = sanitizeSubject(
        renderTemplateString(template.subject, variables, { escapeValues: false })
    );
    const html = renderTemplateString(template.body_html, variables, { escapeValues: true });
    return { subject, html };
}
