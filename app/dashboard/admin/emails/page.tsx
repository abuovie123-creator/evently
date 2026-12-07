"use client";

import React, { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { renderEmailTemplate } from "@/lib/email/templates";
import {
    Mail,
    Plus,
    Save,
    Eye,
    Code2,
    CheckCircle2,
    XCircle,
    RefreshCw,
    Loader2,
    Shield,
    User,
    History
} from "lucide-react";

interface EmailTemplate {
    id?: string;
    slug: string;
    name: string;
    description: string;
    target_role: "user" | "admin";
    subject: string;
    body_html: string;
    variables: string[];
    is_enabled: boolean;
    updated_at?: string;
}

interface EmailLog {
    id: string;
    recipient_email: string;
    template_slug: string;
    subject: string;
    status: string;
    provider: string;
    error_message: string | null;
    created_at: string;
}

const SAMPLE_PREVIEW_VARS: Record<string, string> = {
    recipient_name: "Amaka Okafor",
    sender_name: "Chidi Events",
    client_name: "Tunde Bakare",
    planner_name: "Luxe Soirées",
    event_type: "Traditional Wedding",
    event_date: "Dec 20, 2026",
    status: "accepted",
    message_preview: "Hello! Are you available on December 20th for a 200-guest reception?",
    message: "Your subscription has been updated to Pro Tier.",
    title: "New Activity Alert",
    user_name: "Tunde Bakare",
    user_email: "tunde@example.com",
    user_role: "client",
    amount: "25000",
    login_url: "https://evently.example.com/auth/login",
};

export default function AdminEmailTemplatesPage() {
    const supabase = createClient();
    const { showToast } = useToast();

    const [activeTab, setActiveTab] = useState<"templates" | "logs">("templates");
    const [templates, setTemplates] = useState<EmailTemplate[]>([]);
    const [logs, setLogs] = useState<EmailLog[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<EmailTemplate | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [previewMode, setPreviewMode] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    const loadData = useCallback(async () => {
        setIsLoading(true);
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            window.location.href = "/dashboard/admin/login";
            return;
        }

        const { data: profile } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", session.user.id)
            .single();

        if (profile?.role !== "admin") {
            showToast("Admin access required", "error");
            window.location.href = "/dashboard";
            return;
        }

        const [{ data: tplData, error: tplErr }, { data: logData, error: logErr }] = await Promise.all([
            supabase.from("email_templates").select("*").order("target_role", { ascending: false }).order("name", { ascending: true }),
            supabase.from("email_logs").select("*").order("created_at", { ascending: false }).limit(50),
        ]);

        if (tplErr) {
            console.error("Failed to load email templates:", tplErr);
            showToast("Could not load email templates (run SQL migration first)", "error");
        } else {
            const list = (tplData || []) as EmailTemplate[];
            setTemplates(list);
            setSelectedTemplate(prev => {
                if (prev?.id) {
                    return list.find(t => t.id === prev.id) || list[0] || null;
                }
                return list[0] || null;
            });
        }

        if (!logErr) {
            setLogs((logData || []) as EmailLog[]);
        }

        setIsLoading(false);
    }, [supabase, showToast]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleNewTemplate = () => {
        setIsCreating(true);
        setPreviewMode(false);
        setSelectedTemplate({
            slug: "",
            name: "",
            description: "",
            target_role: "user",
            subject: "",
            body_html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; background: #FAF8F3; color: #1C1A16; border: 1px solid #D4C5A9;">\n  <h2>{{title}}</h2>\n  <p>Hello {{recipient_name}},</p>\n  <p>{{message}}</p>\n  <p><a href="{{login_url}}">Log in to Evently</a></p>\n</div>`,
            variables: ["recipient_name", "title", "message", "login_url"],
            is_enabled: true,
        });
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedTemplate) return;

        const cleanSlug = selectedTemplate.slug.trim().toLowerCase().replace(/\s+/g, "_");
        if (!cleanSlug || !selectedTemplate.name.trim() || !selectedTemplate.subject.trim()) {
            showToast("Slug, name, and subject are required", "error");
            return;
        }

        setIsSaving(true);
        const payload = {
            slug: cleanSlug,
            name: selectedTemplate.name.trim(),
            description: selectedTemplate.description.trim(),
            target_role: selectedTemplate.target_role,
            subject: selectedTemplate.subject,
            body_html: selectedTemplate.body_html,
            variables: selectedTemplate.variables,
            is_enabled: selectedTemplate.is_enabled,
            updated_at: new Date().toISOString(),
        };

        if (isCreating || !selectedTemplate.id) {
            const { data, error } = await supabase
                .from("email_templates")
                .insert(payload)
                .select()
                .single();

            if (error) {
                showToast(error.message || "Failed to create template", "error");
            } else {
                showToast("Email template created", "success");
                setIsCreating(false);
                setSelectedTemplate(data as EmailTemplate);
                await loadData();
            }
        } else {
            const { error } = await supabase
                .from("email_templates")
                .update(payload)
                .eq("id", selectedTemplate.id);

            if (error) {
                showToast(error.message || "Failed to update template", "error");
            } else {
                showToast("Email template saved", "success");
                await loadData();
            }
        }
        setIsSaving(false);
    };

    const toggleEnabled = async (tpl: EmailTemplate) => {
        if (!tpl.id) return;
        const nextVal = !tpl.is_enabled;
        const { error } = await supabase
            .from("email_templates")
            .update({ is_enabled: nextVal, updated_at: new Date().toISOString() })
            .eq("id", tpl.id);

        if (error) {
            showToast("Failed to update status", "error");
        } else {
            setTemplates(prev => prev.map(t => (t.id === tpl.id ? { ...t, is_enabled: nextVal } : t)));
            if (selectedTemplate?.id === tpl.id) {
                setSelectedTemplate({ ...selectedTemplate, is_enabled: nextVal });
            }
            showToast(`Template ${nextVal ? "enabled" : "disabled"}`, "success");
        }
    };

    const renderedPreview = selectedTemplate
        ? renderEmailTemplate(selectedTemplate, SAMPLE_PREVIEW_VARS)
        : null;

    if (isLoading) {
        return (
            <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="animate-spin text-[#C4A55A] w-8 h-8" />
            </div>
        );
    }

    return (
        <div className="space-y-8 text-cream">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#C4A55A] mb-2">
                        Notification Mailer
                    </p>
                    <h1 className="text-3xl md:text-4xl font-serif font-semibold tracking-tight">
                        Email Templates &amp; Logs
                    </h1>
                    <p className="text-xs text-cream/60 mt-1">
                        Edit notification emails for users and admin alerts. Currently running in safe dry-run mode until a live provider is connected.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setActiveTab("templates")}
                        className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors ${
                            activeTab === "templates"
                                ? "bg-[#C4A55A] text-[#111111]"
                                : "bg-white/5 text-cream/70 hover:bg-white/10"
                        }`}
                    >
                        <Mail size={14} /> Templates ({templates.length})
                    </button>
                    <button
                        onClick={() => setActiveTab("logs")}
                        className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors ${
                            activeTab === "logs"
                                ? "bg-[#C4A55A] text-[#111111]"
                                : "bg-white/5 text-cream/70 hover:bg-white/10"
                        }`}
                    >
                        <History size={14} /> Logs ({logs.length})
                    </button>
                </div>
            </div>

            {activeTab === "templates" ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Template List */}
                    <div className="lg:col-span-4 space-y-3">
                        <button
                            onClick={handleNewTemplate}
                            className="w-full py-3 px-4 rounded-xl border border-dashed border-[#C4A55A]/50 text-[#C4A55A] hover:bg-[#C4A55A]/10 transition-colors flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wider"
                        >
                            <Plus size={15} /> Add New Template
                        </button>

                        <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1">
                            {templates.map(tpl => {
                                const isSelected = !isCreating && selectedTemplate?.id === tpl.id;
                                return (
                                    <div
                                        key={tpl.id || tpl.slug}
                                        onClick={() => {
                                            setIsCreating(false);
                                            setSelectedTemplate(tpl);
                                        }}
                                        className={`p-4 rounded-xl border cursor-pointer transition-all ${
                                            isSelected
                                                ? "bg-white/10 border-[#C4A55A]"
                                                : "bg-[#141414] border-white/10 hover:border-white/25"
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                                                            tpl.target_role === "admin"
                                                                ? "bg-[#C4A55A]/20 text-[#C4A55A]"
                                                                : "bg-blue-500/20 text-blue-300"
                                                        }`}
                                                    >
                                                        {tpl.target_role === "admin" ? <Shield size={10} /> : <User size={10} />}
                                                        {tpl.target_role}
                                                    </span>
                                                    <span className="text-[10px] font-mono text-cream/40 truncate">
                                                        {tpl.slug}
                                                    </span>
                                                </div>
                                                <h3 className="text-sm font-semibold text-cream truncate">
                                                    {tpl.name}
                                                </h3>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleEnabled(tpl);
                                                }}
                                                title={tpl.is_enabled ? "Disable template" : "Enable template"}
                                                className="shrink-0 mt-1"
                                            >
                                                {tpl.is_enabled ? (
                                                    <CheckCircle2 size={18} className="text-emerald-400" />
                                                ) : (
                                                    <XCircle size={18} className="text-cream/30" />
                                                )}
                                            </button>
                                        </div>
                                        {tpl.description && (
                                            <p className="text-[11px] text-cream/50 mt-1.5 line-clamp-2">
                                                {tpl.description}
                                            </p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Template Editor / Preview */}
                    <div className="lg:col-span-8">
                        {selectedTemplate ? (
                            <form
                                onSubmit={handleSave}
                                className="bg-[#141414] border border-white/10 rounded-2xl p-6 space-y-5"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                                    <h2 className="text-lg font-serif font-semibold">
                                        {isCreating ? "Create Email Template" : `Edit: ${selectedTemplate.name}`}
                                    </h2>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setPreviewMode(!previewMode)}
                                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold flex items-center gap-1.5"
                                        >
                                            {previewMode ? <Code2 size={14} /> : <Eye size={14} />}
                                            {previewMode ? "Edit HTML" : "Live Preview"}
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={isSaving}
                                            className="px-4 py-1.5 rounded-lg bg-[#C4A55A] text-[#111111] hover:bg-[#d4b66a] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-50"
                                        >
                                            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                            Save Template
                                        </button>
                                    </div>
                                </div>

                                {previewMode && renderedPreview ? (
                                    <div className="space-y-4">
                                        <div className="p-3 rounded-lg bg-black/40 border border-white/10">
                                            <span className="text-[10px] uppercase tracking-wider text-cream/40 block">
                                                Rendered Subject
                                            </span>
                                            <p className="text-sm font-medium text-cream mt-0.5">
                                                {renderedPreview.subject}
                                            </p>
                                        </div>
                                        <div className="rounded-xl overflow-hidden border border-white/10 bg-white">
                                            <iframe
                                                title="Email preview"
                                                srcDoc={renderedPreview.html}
                                                className="w-full h-[420px] border-0"
                                                sandbox=""
                                            />
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                    Template Name
                                                </label>
                                                <input
                                                    type="text"
                                                    value={selectedTemplate.name}
                                                    onChange={(e) =>
                                                        setSelectedTemplate({ ...selectedTemplate, name: e.target.value })
                                                    }
                                                    className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-cream focus:outline-none focus:border-[#C4A55A]"
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                    Slug (matches notification type)
                                                </label>
                                                <input
                                                    type="text"
                                                    value={selectedTemplate.slug}
                                                    disabled={!isCreating && Boolean(selectedTemplate.id)}
                                                    onChange={(e) =>
                                                        setSelectedTemplate({ ...selectedTemplate, slug: e.target.value })
                                                    }
                                                    placeholder="e.g. booking_new"
                                                    className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-mono text-cream disabled:opacity-50 focus:outline-none focus:border-[#C4A55A]"
                                                    required
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                    Target Role
                                                </label>
                                                <select
                                                    value={selectedTemplate.target_role}
                                                    onChange={(e) =>
                                                        setSelectedTemplate({
                                                            ...selectedTemplate,
                                                            target_role: e.target.value as "user" | "admin",
                                                        })
                                                    }
                                                    className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-cream focus:outline-none focus:border-[#C4A55A]"
                                                >
                                                    <option value="user">User (Client / Planner)</option>
                                                    <option value="admin">Admin Only</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                    Description
                                                </label>
                                                <input
                                                    type="text"
                                                    value={selectedTemplate.description || ""}
                                                    onChange={(e) =>
                                                        setSelectedTemplate({ ...selectedTemplate, description: e.target.value })
                                                    }
                                                    className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-cream focus:outline-none focus:border-[#C4A55A]"
                                                />
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                Email Subject
                                            </label>
                                            <input
                                                type="text"
                                                value={selectedTemplate.subject}
                                                onChange={(e) =>
                                                    setSelectedTemplate({ ...selectedTemplate, subject: e.target.value })
                                                }
                                                className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-cream focus:outline-none focus:border-[#C4A55A]"
                                                required
                                            />
                                        </div>

                                        {selectedTemplate.variables?.length > 0 && (
                                            <div>
                                                <span className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                    Available Variables (click to append to body)
                                                </span>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {selectedTemplate.variables.map((v) => (
                                                        <button
                                                            key={v}
                                                            type="button"
                                                            onClick={() =>
                                                                setSelectedTemplate({
                                                                    ...selectedTemplate,
                                                                    body_html: `${selectedTemplate.body_html}{{${v}}}`,
                                                                })
                                                            }
                                                            className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-[#C4A55A]/20 text-[11px] font-mono text-[#C4A55A] border border-white/10"
                                                        >
                                                            {`{{${v}}}`}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-cream/60 mb-1.5">
                                                Email Body (HTML)
                                            </label>
                                            <textarea
                                                rows={12}
                                                value={selectedTemplate.body_html}
                                                onChange={(e) =>
                                                    setSelectedTemplate({ ...selectedTemplate, body_html: e.target.value })
                                                }
                                                className="w-full bg-black/40 border border-white/15 rounded-xl p-3.5 text-xs font-mono text-cream focus:outline-none focus:border-[#C4A55A]"
                                                required
                                            />
                                        </div>
                                    </>
                                )}
                            </form>
                        ) : (
                            <div className="bg-[#141414] border border-white/10 rounded-2xl p-12 text-center text-cream/50 text-sm">
                                Select a template or click &ldquo;Add New Template&rdquo; to begin.
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <div className="bg-[#141414] border border-white/10 rounded-2xl p-6 space-y-4">
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-serif font-semibold">Recent Email Logs</h2>
                        <button
                            onClick={loadData}
                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold flex items-center gap-1.5"
                        >
                            <RefreshCw size={13} /> Refresh
                        </button>
                    </div>

                    {logs.length === 0 ? (
                        <p className="text-sm text-cream/50 py-8 text-center">
                            No email logs recorded yet.
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-white/10 text-cream/50 uppercase tracking-wider text-[10px]">
                                    <tr>
                                        <th className="py-3 pr-4">Time</th>
                                        <th className="py-3 pr-4">Recipient</th>
                                        <th className="py-3 pr-4">Template</th>
                                        <th className="py-3 pr-4">Subject</th>
                                        <th className="py-3 pr-4">Provider</th>
                                        <th className="py-3">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {logs.map((log) => (
                                        <tr key={log.id} className="hover:bg-white/5">
                                            <td className="py-3 pr-4 whitespace-nowrap text-cream/60">
                                                {new Date(log.created_at).toLocaleString()}
                                            </td>
                                            <td className="py-3 pr-4 font-mono">{log.recipient_email}</td>
                                            <td className="py-3 pr-4 font-mono text-[#C4A55A]">{log.template_slug}</td>
                                            <td className="py-3 pr-4 max-w-xs truncate">{log.subject}</td>
                                            <td className="py-3 pr-4 text-cream/60">{log.provider}</td>
                                            <td className="py-3">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                        log.status === "sent"
                                                            ? "bg-emerald-500/20 text-emerald-300"
                                                            : log.status === "logged"
                                                            ? "bg-blue-500/20 text-blue-300"
                                                            : log.status === "skipped"
                                                            ? "bg-amber-500/20 text-amber-300"
                                                            : "bg-red-500/20 text-red-300"
                                                    }`}
                                                >
                                                    {log.status}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
