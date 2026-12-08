"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { normalizePlanId, getNextUpgradeTier } from "@/lib/plans";
import {
    User,
    Bell,
    Shield,
    CreditCard,
    Mail,
    Lock,
    Eye,
    EyeOff,
    CheckCircle2,
    Clock,
    XCircle,
    Save,
    Trash2,
    ExternalLink,
    History,
    FileText,
    LifeBuoy
} from "lucide-react";
import { SupportTicketForm } from "@/components/SupportTicketForm";

interface Invoice {
    id: string;
    reference: string;
    title: string;
    date: string;
    rawDate: string;
    amount: number;
    method: string;
    status: string;
}

interface PlanOption {
    id: string;
    name: string;
    price: number | string;
    period?: string;
}

interface NotificationItem {
    title: string;
    desc: string;
}

export default function SettingsPage() {
    const { showToast } = useToast();
    const [activeTab, setActiveTab] = useState("account");
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [profile, setProfile] = useState<any>(null);
    const [fullName, setFullName] = useState("");
    const [bio, setBio] = useState("");
    const [email, setEmail] = useState("");
    const [plans, setPlans] = useState<PlanOption[]>([]);
    const [invoices, setInvoices] = useState<Invoice[]>([]);

    const supabase = useMemo(() => createClient(), []);

    React.useEffect(() => {
        const fetchProfileAndBilling = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user) {
                setIsLoading(false);
                return;
            }

            setEmail(session.user.email || "");

            const [
                { data: profileData, error: profileError },
                { data: settingsData },
                { data: txData },
                { data: btData }
            ] = await Promise.all([
                supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single(),
                supabase
                    .from('platform_settings')
                    .select('subscription_plans')
                    .eq('id', 'default')
                    .single(),
                supabase
                    .from('transactions')
                    .select('id, amount, status, method, plan_name, created_at')
                    .eq('profile_id', session.user.id)
                    .order('created_at', { ascending: false }),
                supabase
                    .from('bank_transfers')
                    .select('id, amount, status, target_tier, notes, created_at')
                    .eq('profile_id', session.user.id)
                    .order('created_at', { ascending: false })
            ]);

            if (!profileError && profileData) {
                setProfile(profileData);
                setFullName(profileData.full_name || "");
                setBio(profileData.bio || "");
            }

            if (settingsData?.subscription_plans) {
                setPlans(settingsData.subscription_plans);
            }

            const combined: Invoice[] = [
                ...(txData || []).map((tx: any) => ({
                    id: tx.id,
                    reference: `TX-${String(tx.id).slice(0, 8).toUpperCase()}`,
                    title: tx.plan_name || "Subscription / Boost",
                    date: new Date(tx.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric', year: 'numeric' }),
                    rawDate: tx.created_at,
                    amount: Number(tx.amount || 0),
                    method: tx.method ? String(tx.method).replace(/_/g, ' ') : 'Online Payment',
                    status: tx.status || 'pending'
                })),
                ...(btData || []).map((bt: any) => ({
                    id: bt.id,
                    reference: `BT-${String(bt.id).slice(0, 8).toUpperCase()}`,
                    title: bt.target_tier
                        ? `${String(bt.target_tier).toUpperCase()} Tier / Boost`
                        : (bt.notes || "Bank Transfer"),
                    date: new Date(bt.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric', year: 'numeric' }),
                    rawDate: bt.created_at,
                    amount: Number(bt.amount || 0),
                    method: 'Bank Transfer',
                    status: bt.status || 'pending'
                }))
            ].sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime());

            setInvoices(combined);
            setIsLoading(false);
        };
        fetchProfileAndBilling();
    }, [supabase]);

    const handleSaveAccount = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) return;

        const { error } = await supabase
            .from('profiles')
            .update({
                full_name: fullName,
                bio: bio
            })
            .eq('id', session.user.id);

        if (error) {
            showToast("Failed to update profile", "error");
        } else {
            showToast("Profile updated successfully", "success");
        }
    };

    const tabs = [
        { id: "account", label: "Account", icon: User },
        { id: "notifications", label: "Notifications", icon: Bell },
        { id: "security", label: "Security", icon: Shield },
        { id: "billing", label: "Billing", icon: CreditCard },
        { id: "support", label: "Support", icon: LifeBuoy },
    ];

    const renderAccount = () => (
        <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest pl-1">Full Name</label>
                    <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="John Doe"
                        className="w-full bg-foreground/5 border border-foreground/10 rounded-2xl px-4 py-3 text-foreground focus:outline-none focus:border-blue-500/50 transition-colors"
                    />
                </div>
                <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest pl-1">Email Address</label>
                    <div className="relative">
                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                        <input
                            type="email"
                            disabled
                            value={email}
                            placeholder="user@example.com"
                            className="w-full bg-foreground/5 border border-foreground/5 rounded-2xl pl-12 pr-4 py-3 text-gray-500 cursor-not-allowed"
                        />
                    </div>
                </div>
                <div className="space-y-2 md:col-span-2">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest pl-1">Bio / Headline</label>
                    <textarea
                        rows={3}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Tell the world about yourself..."
                        className="w-full bg-foreground/5 border border-foreground/10 rounded-2xl px-4 py-3 text-foreground focus:outline-none focus:border-blue-500/50 transition-colors resize-none"
                    />
                </div>
            </div>
            <div className="flex justify-end pt-4">
                <Button onClick={handleSaveAccount} className="bg-charcoal hover:bg-charcoal/80 text-cream gap-2 h-12 rounded-2xl px-8 font-bold">
                    <Save size={18} /> Save Changes
                </Button>
            </div>
        </div>
    );

    const renderNotifications = () => (
        <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
            <div className="space-y-4">
                {[
                    { title: "Booking Requests", desc: "Get notified when someone requests a booking." },
                    { title: "Platform Updates", desc: "News about features and system maintenance." },
                    { title: "Security Alerts", desc: "Important notices about your account security." },
                    { title: "Marketing Emails", desc: "Promotions and event planning tips." },
                ].map((item: NotificationItem, i: number) => (
                    <div key={i} className="flex items-center justify-between p-4 bg-foreground/[0.03] border border-foreground/10 rounded-2xl">
                        <div>
                            <p className="font-bold">{item.title}</p>
                            <p className="text-xs text-gray-500">{item.desc}</p>
                        </div>
                        <div className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" defaultChecked={i < 3} />
                            <div className="w-11 h-6 bg-foreground/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-foreground after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-foreground after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );

    const renderSecurity = () => (
        <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
            <div className="space-y-4">
                <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-2xl flex items-center gap-4 text-yellow-500">
                    <Shield size={24} />
                    <p className="text-sm">We recommend enabling Two-Factor Authentication for better security.</p>
                </div>

                <div className="space-y-4 pt-4">
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-gray-500 uppercase tracking-widest pl-1">New Password</label>
                        <div className="relative">
                            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                            <input
                                type={showPassword ? "text" : "password"}
                                className="w-full bg-foreground/5 border border-foreground/10 rounded-2xl pl-12 pr-12 py-3 text-foreground focus:outline-none focus:border-blue-500/50 transition-colors"
                            />
                            <button
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 hover:text-foreground"
                            >
                                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>
                    </div>
                    <Button variant="outline" className="w-full md:w-auto">Update Password</Button>
                </div>
            </div>

            <div className="pt-8 border-t border-foreground/10">
                <h4 className="text-red-400 font-bold mb-4 flex items-center gap-2">
                    <Trash2 size={18} /> Danger Zone
                </h4>
                <Card className="border-red-500/20 bg-red-500/5">
                    <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
                        <div>
                            <p className="font-bold text-foreground">Delete Account</p>
                            <p className="text-xs text-gray-400">Permanently remove all your data from the platform.</p>
                        </div>
                        <Button variant="outline" className="border-red-500/50 text-red-500 hover:bg-red-500 hover:text-white transition-all">
                            Delete Permanentely
                        </Button>
                    </div>
                </Card>
            </div>
        </div>
    );

    const activePlanId = normalizePlanId(profile?.plan_id, profile?.subscription_end_date);
    const nextUpgradeTier = getNextUpgradeTier(profile?.plan_id, profile?.subscription_end_date);
    const activePlan = plans.find((p) => normalizePlanId(p.id) === activePlanId);
    const activePlanName = activePlan?.name || (activePlanId.charAt(0).toUpperCase() + activePlanId.slice(1));
    const activePlanPrice = Number(activePlan?.price ?? 0);
    const activePlanPeriod = activePlan?.period || "month";

    const handleDownloadInvoice = (inv: Invoice) => {
        const content = [
            "EVENTLY - PAYMENT INVOICE",
            "=========================",
            `Reference: ${inv.reference}`,
            `Item: ${inv.title}`,
            `Date: ${inv.date}`,
            `Method: ${inv.method}`,
            `Amount: ₦${inv.amount.toLocaleString()}`,
            `Status: ${inv.status.toUpperCase()}`,
            `Account: ${fullName || email}`
        ].join("\n");

        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${inv.reference}.txt`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const renderBilling = () => (
        <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
            <Card className="bg-gradient-to-br from-charcoal/5 to-gold/10 border-gold/20 p-8 text-center md:text-left">
                <div className="flex flex-col md:flex-row justify-between items-center gap-6">
                    <div>
                        <span className="px-3 py-1 bg-charcoal text-cream text-[10px] font-bold uppercase tracking-widest rounded-full mb-4 inline-block">
                            Current Plan: {activePlanName}
                        </span>
                        <h3 className="text-3xl font-extrabold mb-2 text-foreground">
                            {activePlanPrice > 0 ? (
                                <>
                                    ₦{activePlanPrice.toLocaleString()}
                                    <span className="text-lg font-normal text-muted-foreground">/{activePlanPeriod}</span>
                                </>
                            ) : (
                                <>Free</>
                            )}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                            {profile?.subscription_end_date && activePlanId !== "starter"
                                ? `Next billing date: ${new Date(profile.subscription_end_date).toLocaleDateString('en-NG', { month: 'long', day: 'numeric', year: 'numeric' })}`
                                : "Free Forever Tier"}
                        </p>
                    </div>
                    <Link href={`/payout?tier=${nextUpgradeTier || "elite"}`}>
                        <Button className="bg-charcoal text-cream hover:bg-charcoal/80">
                            {nextUpgradeTier ? `Upgrade to ${nextUpgradeTier.toUpperCase()}` : "Renew Elite Plan"}
                        </Button>
                    </Link>
                </div>
            </Card>

            <div className="space-y-4">
                <h4 className="font-bold flex items-center gap-2">
                    <History size={18} /> Recent Invoices
                </h4>
                {invoices.length === 0 ? (
                    <div className="p-8 text-center bg-foreground/[0.02] border border-foreground/10 rounded-2xl">
                        <FileText className="mx-auto text-muted-foreground/30 mb-3" size={28} />
                        <p className="text-sm font-medium text-muted-foreground">No invoices or payment history yet.</p>
                        <p className="text-xs text-muted-foreground/70 mt-1">Your tier upgrades and ad boost payments will appear here.</p>
                    </div>
                ) : (
                    invoices.map((inv: Invoice) => {
                        const statusLower = inv.status.toLowerCase();
                        const isSuccess = statusLower === "completed" || statusLower === "approved" || statusLower === "paid";
                        const isFailed = statusLower === "failed" || statusLower === "declined";

                        return (
                            <div key={inv.id} className="flex items-center justify-between gap-4 p-4 bg-foreground/[0.03] border border-foreground/10 rounded-2xl">
                                <div className="flex items-center gap-4 min-w-0">
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                        isSuccess ? "bg-green-500/10 text-green-500" :
                                        isFailed ? "bg-red-500/10 text-red-500" :
                                        "bg-amber-500/10 text-amber-500"
                                    }`}>
                                        {isSuccess ? <CheckCircle2 size={20} /> : isFailed ? <XCircle size={20} /> : <Clock size={20} />}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="font-bold text-sm truncate">{inv.title}</p>
                                        <p className="text-xs text-muted-foreground truncate">
                                            {inv.reference} · {inv.date} · <span className="capitalize">{inv.method}</span>
                                        </p>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="font-bold text-sm">₦{inv.amount.toLocaleString()}</p>
                                    <div className="flex items-center justify-end gap-2 mt-0.5">
                                        <span className={`text-[10px] font-bold uppercase tracking-wider ${
                                            isSuccess ? "text-green-500" : isFailed ? "text-red-500" : "text-amber-500"
                                        }`}>
                                            {inv.status}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => handleDownloadInvoice(inv)}
                                            className="text-[10px] font-bold text-blue-400 hover:underline"
                                        >
                                            Download
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );

    const renderSupport = () => (
        <div className="animate-in fade-in slide-in-from-right-4 duration-500">
            <SupportTicketForm />
        </div>
    );

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
                <div className="w-12 h-12 border-4 border-charcoal/10 border-t-charcoal rounded-full animate-spin" />
                <p className="text-muted-foreground font-medium animate-pulse">Loading settings...</p>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div>
                <h1 className="text-4xl font-extrabold tracking-tight mb-2">Settings</h1>
                <p className="text-muted-foreground">Control your account, security, and notification preferences.</p>
            </div>

            <div className="flex gap-2 p-1 bg-foreground/5 rounded-2xl border border-foreground/10 w-full overflow-x-auto scrollbar-hide">
                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all duration-300 min-w-fit flex-shrink-0 ${activeTab === tab.id ? 'bg-charcoal text-cream shadow-lg shadow-charcoal/20' : 'text-muted-foreground hover:text-foreground hover:bg-foreground/5'}`}
                    >
                        <tab.icon size={18} />
                        {tab.label}
                    </button>
                ))}
            </div>

            <main className="pt-4">
                {activeTab === "account" && renderAccount()}
                {activeTab === "notifications" && renderNotifications()}
                {activeTab === "security" && renderSecurity()}
                {activeTab === "billing" && renderBilling()}
                {activeTab === "support" && renderSupport()}
            </main>
        </div>
    );
}
