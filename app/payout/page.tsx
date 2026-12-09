"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import {
    CreditCard,
    Building2,
    Upload,
    ArrowLeft,
    CheckCircle2,
    AlertCircle,
    Info
} from "lucide-react";
import Link from "next/link";
import { normalizePlanId, sortPlansByTier, getTierPriorityRank, getNextUpgradeTier, PlanTierId } from "@/lib/plans";
import { AutoGatewayId, DEFAULT_GATEWAY_KEYS, GatewayKeysConfig, normalizeGatewayKeys } from "@/lib/gateways";

function PayoutContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const { showToast } = useToast();
    const tierId = searchParams.get("tier");
    const cycleParam = searchParams.get("cycle");

    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [selectedMethod, setSelectedMethod] = useState<"gateway" | "manual">("gateway");
    const [availablePlans, setAvailablePlans] = useState<any[]>([]);
    const [selectedTier, setSelectedTier] = useState<any>(null);
    const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(cycleParam === "yearly" ? "yearly" : "monthly");
    const [amount, setAmount] = useState("");
    const [screenshot, setScreenshot] = useState<File | null>(null);
    const [user, setUser] = useState<any>(null);
    const [currentPlanId, setCurrentPlanId] = useState<PlanTierId>("starter");

    const [gatewayKeys, setGatewayKeys] = useState<GatewayKeysConfig>(DEFAULT_GATEWAY_KEYS);

    useEffect(() => {
        const initCheckout = async () => {
            const supabase = createClient();
            const { data: { session } } = await supabase.auth.getSession();

            if (!session) {
                showToast("Please login to continue", "error");
                router.push("/auth/login");
                return;
            }
            setUser(session.user);

            // Fetch current user plan & platform settings in parallel
            const [{ data: profile }, { data: settings }] = await Promise.all([
                supabase
                    .from('profiles')
                    .select('plan_id, subscription_end_date')
                    .eq('id', session.user.id)
                    .single(),
                supabase
                    .from('platform_settings')
                    .select('subscription_plans, gateway_keys')
                    .eq('id', 'default')
                    .single()
            ]);

            const userCurrentTier = normalizePlanId(profile?.plan_id, profile?.subscription_end_date);
            setCurrentPlanId(userCurrentTier);

            const fallbackPlans = [
                { id: "pro", name: "Pro", price: "5000", period: "month" },
                { id: "elite", name: "Elite", price: "15000", period: "month" }
            ];
            const allPlans: any[] = sortPlansByTier<any>(
                (settings?.subscription_plans || fallbackPlans).filter((p: any) => Number(p.price) > 0)
            );
            setAvailablePlans(allPlans);

            const defaultTier = tierId ? normalizePlanId(tierId) : (getNextUpgradeTier(userCurrentTier) || "elite");
            const plan = allPlans.find((p: any) => normalizePlanId(p.id) === defaultTier) || allPlans[0];
            if (plan) {
                setSelectedTier(plan);
                const base = Number(plan.price) || 0;
                setAmount(String(cycleParam === "yearly" ? base * 10 : base));
            } else {
                router.push("/pricing");
            }

            if (settings?.gateway_keys) {
                const normalized = normalizeGatewayKeys(settings.gateway_keys);
                setGatewayKeys(normalized);
                const hasAuto =
                    normalized.paystack.enabled !== false ||
                    normalized.flutterwave.enabled !== false ||
                    normalized.korapay.enabled !== false;
                if (!hasAuto && normalized.manual.enabled !== false) {
                    setSelectedMethod("manual");
                }
            }
            setIsLoading(false);
        };
        initCheckout();
    }, [tierId, cycleParam, router, showToast]);

    const handleSelectPlan = (plan: any, cycle: "monthly" | "yearly" = billingCycle) => {
        setSelectedTier(plan);
        setBillingCycle(cycle);
        const base = Number(plan.price) || 0;
        setAmount(String(cycle === "yearly" ? base * 10 : base));
    };

    const isPaystackEnabled = gatewayKeys.paystack.enabled !== false;
    const isFlutterwaveEnabled = gatewayKeys.flutterwave.enabled !== false;
    const isKorapayEnabled = gatewayKeys.korapay.enabled !== false;
    const isManualEnabled = gatewayKeys.manual.enabled !== false;
    const hasAnyAutoGateway = isPaystackEnabled || isFlutterwaveEnabled || isKorapayEnabled;

    const enabledAutoGatewayLabels = [
        isPaystackEnabled ? "Paystack" : null,
        isFlutterwaveEnabled ? "Flutterwave" : null,
        isKorapayEnabled ? "Korapay" : null,
    ].filter(Boolean) as string[];

    const manualDetails = gatewayKeys.manual;

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setScreenshot(e.target.files[0]);
        }
    };

    const handleSubmitManual = async () => {
        if (!screenshot) {
            showToast("Please upload a payment screenshot", "error");
            return;
        }

        setIsSubmitting(true);
        const supabase = createClient();

        try {
            // 1. Upload screenshot to storage
            const fileExt = screenshot.name.split('.').pop();
            const fileName = `${user.id}_${Date.now()}.${fileExt}`;

            const { error: uploadError, data: uploadData } = await supabase.storage
                .from('payment-proofs')
                .upload(fileName, screenshot, {
                    cacheControl: '3600',
                    upsert: false
                });

            if (uploadError) {
                console.error("Upload Error:", uploadError);
                if (uploadError.message === "Bucket not found") {
                    throw new Error("Payment proofs storage is not configured. Please contact admin.");
                }
                throw uploadError;
            }

            // 2. Record request in bank_transfers
            const { error: dbError } = await supabase
                .from('bank_transfers')
                .insert({
                    profile_id: user.id,
                    amount: parseFloat(amount),
                    screenshot_url: fileName,
                    target_tier: selectedTier.id,
                    notes: `${selectedTier.name} (${billingCycle}) - Manual Bank Transfer`,
                    status: 'pending'
                });

            if (dbError) throw dbError;

            showToast("Payment request submitted! Admin will verify soon.", "success");
            router.push("/dashboard/planner");
        } catch (error: any) {
            showToast(error.message || "Something went wrong", "error");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleGatewayCheckout = async (gateway: AutoGatewayId) => {
        setIsSubmitting(true);
        try {
            const response = await fetch(`/api/checkout/${gateway}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tierId: selectedTier.id,
                    amount: Number(amount),
                    cycle: billingCycle,
                    userId: user.id,
                    email: user.email
                })
            });

            const data = await response.json();

            if (!response.ok) throw new Error(data.error || "Failed to initialize payment");

            // Redirect to securely generated checkout URL
            if (data.authorizationUrl) {
                window.location.href = data.authorizationUrl;
            } else {
                throw new Error("Invalid response from payment gateway");
            }

        } catch (error: any) {
            console.error("Gateway error:", error);
            showToast(error.message || `Error connecting to ${gateway}`, "error");
            setIsSubmitting(false);
        }
    };

    if (isLoading) return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF8F3]">
            <div className="w-8 h-8 border-4 border-[#C4A55A]/30 border-t-[#C4A55A] rounded-full animate-spin" />
        </div>
    );

    return (
        <main className="min-h-screen bg-[#FAF8F3] text-[#1C1A16] p-6 pt-32 pb-20">
            <div className="max-w-4xl mx-auto space-y-12">
                <header className="flex items-center gap-4">
                    <Link href="/pricing" className="p-2 hover:bg-[#1A2E1A]/5 rounded-none border border-transparent hover:border-[#D4C5A9]/30 transition-all">
                        <ArrowLeft size={20} className="text-[#1A2E1A]" />
                    </Link>
                    <div>
                        <h1 className="text-4xl font-serif text-[#1C1A16]">Checkout</h1>
                        <p className="text-[#6B5E4E] italic">
                            {selectedTier && normalizePlanId(selectedTier.id) === currentPlanId
                                ? `Renew ${selectedTier?.name} Plan`
                                : selectedTier && getTierPriorityRank(selectedTier.id) < getTierPriorityRank(currentPlanId)
                                    ? `Switch to ${selectedTier?.name} Plan`
                                    : `Upgrade to ${selectedTier?.name} Plan`}
                        </p>
                    </div>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
                    {/* Payment Form */}
                    <div className="lg:col-span-2 space-y-8">
                        {availablePlans.length > 0 && (
                            <section className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <h3 className="text-xl font-serif text-[#1C1A16]">Selected Plan</h3>
                                    <div className="inline-flex border border-[#D4C5A9]/40 bg-white p-1">
                                        {(["monthly", "yearly"] as const).map((cycle) => (
                                            <button
                                                key={cycle}
                                                type="button"
                                                onClick={() => handleSelectPlan(selectedTier, cycle)}
                                                className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest transition-all ${
                                                    billingCycle === cycle
                                                        ? "bg-[#1A2E1A] text-white"
                                                        : "text-[#6B5E4E] hover:text-[#1C1A16]"
                                                }`}
                                            >
                                                {cycle === "yearly" ? "Yearly (-20%)" : "Monthly"}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {availablePlans.map((plan) => {
                                        const isSelected = selectedTier?.id === plan.id;
                                        const planTier = normalizePlanId(plan.id);
                                        const planRank = getTierPriorityRank(planTier);
                                        const currentRank = getTierPriorityRank(currentPlanId);
                                        const relationLabel =
                                            planTier === currentPlanId
                                                ? "Current • Renew"
                                                : planRank > currentRank
                                                    ? "Upgrade"
                                                    : "Downgrade";
                                        const planPrice = billingCycle === "yearly" ? Number(plan.price) * 10 : Number(plan.price);
                                        return (
                                            <button
                                                key={plan.id}
                                                type="button"
                                                onClick={() => handleSelectPlan(plan, billingCycle)}
                                                className={`p-4 border text-left transition-all flex items-center justify-between ${
                                                    isSelected
                                                        ? "border-[#C4A55A] bg-white shadow-md"
                                                        : "border-[#D4C5A9]/30 bg-[#F5F0E8] hover:border-[#C4A55A]/50"
                                                }`}
                                            >
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <p className="font-serif text-lg text-[#1C1A16]">{plan.name}</p>
                                                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#1A2E1A]/10 text-[#1A2E1A]">
                                                            {relationLabel}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-[#6B5E4E] uppercase tracking-wider">
                                                        {billingCycle === "yearly" ? "Annual" : "Monthly"}
                                                    </p>
                                                </div>
                                                <span className="font-bold text-[#1C1A16]">₦{planPrice.toLocaleString()}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        )}

                        <section className="space-y-6">
                            <h3 className="text-2xl font-serif flex items-center gap-2 text-[#1C1A16]">
                                <CreditCard className="text-[#8B7355]" size={20} />
                                Select Payment Method
                            </h3>

                            {!hasAnyAutoGateway && !isManualEnabled ? (
                                <div className="p-6 bg-white border border-[#D4C5A9]/40 text-center space-y-2">
                                    <AlertCircle className="mx-auto text-[#8B7355]" size={24} />
                                    <p className="font-serif text-lg text-[#1C1A16]">Checkout Unavailable</p>
                                    <p className="text-xs text-[#6B5E4E]">No payment methods are currently enabled. Please contact support.</p>
                                </div>
                            ) : (
                                <div className={`grid grid-cols-1 ${hasAnyAutoGateway && isManualEnabled ? "sm:grid-cols-2" : ""} gap-4`}>
                                    {hasAnyAutoGateway && (
                                        <button
                                            onClick={() => setSelectedMethod("gateway")}
                                            className={`p-6 border transition-all text-left space-y-3 rounded-none ${selectedMethod === "gateway"
                                                ? "border-[#C4A55A] bg-white shadow-xl"
                                                : "border-[#D4C5A9]/30 hover:border-[#C4A55A]/50 bg-[#F5F0E8]"
                                                }`}
                                        >
                                            <div className="w-10 h-10 rounded-full bg-[#1A2E1A] flex items-center justify-center text-[#F5F0E8]">
                                                <Zap size={20} />
                                            </div>
                                            <span className="font-serif text-lg block text-[#1C1A16]">Pay Instant (ATM/Transfer)</span>
                                            <p className="text-xs text-[#6B5E4E] font-light">
                                                Pay via {enabledAutoGatewayLabels.join(", ")}
                                            </p>
                                        </button>
                                    )}

                                    {isManualEnabled && (
                                        <button
                                            onClick={() => setSelectedMethod("manual")}
                                            className={`p-6 border transition-all text-left space-y-3 rounded-none ${selectedMethod === "manual"
                                                ? "border-[#C4A55A] bg-white shadow-xl"
                                                : "border-[#D4C5A9]/30 hover:border-[#C4A55A]/50 bg-[#F5F0E8]"
                                                }`}
                                        >
                                            <div className="w-10 h-10 rounded-full bg-[#8B7355] flex items-center justify-center text-[#F5F0E8]">
                                                <Building2 size={20} />
                                            </div>
                                            <span className="font-serif text-lg block text-[#1C1A16]">Manual Bank Transfer</span>
                                            <p className="text-xs text-[#6B5E4E] font-light">Upload receipt for admin approval</p>
                                        </button>
                                    )}
                                </div>
                            )}
                        </section>

                        {selectedMethod === "manual" && isManualEnabled && (
                            <section className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-500">
                                <div className="p-6 bg-white border border-[#D4C5A9]/30 rounded-none space-y-4">
                                    <div className="flex gap-4">
                                        <Info className="text-[#8B7355] shrink-0" size={20} />
                                        <div className="space-y-2">
                                            <p className="font-serif text-[#1C1A16] text-lg">Our Bank Details</p>
                                            <div className="space-y-1 text-sm text-[#6B5E4E]">
                                                <p>Bank: <span className="text-[#1C1A16] font-bold">{manualDetails.bankName}</span></p>
                                                <p>Account: <span className="text-[#1C1A16] font-bold">{manualDetails.accountNumber}</span></p>
                                                <p>Name: <span className="text-[#1C1A16] font-bold">{manualDetails.accountName}</span></p>
                                                {manualDetails.additionalInfo && (
                                                    <div className="mt-4 pt-4 border-t border-[#D4C5A9]/30">
                                                        <p className="text-[10px] uppercase tracking-widest text-[#8B7355] font-bold mb-1">Note</p>
                                                        <p className="text-xs text-[#6B5E4E] italic leading-relaxed">{manualDetails.additionalInfo}</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-[#8B7355]">Amount Paid (₦)</label>
                                    <Input
                                        type="number"
                                        placeholder="Enter amount"
                                        value={amount}
                                        onChange={(e) => setAmount(e.target.value)}
                                        className="rounded-none border-[#D4C5A9]/30 h-14 bg-white focus:border-[#C4A55A]"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-[#8B7355]">Upload Screenshot</label>
                                    <div className="relative group">
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleFileUpload}
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                                        />
                                        <div className={`p-8 border border-[#D4C5A9]/30 rounded-none flex flex-col items-center justify-center transition-all bg-white ${screenshot ? "bg-[#F5F0E8] border-[#C4A55A]" : "group-hover:border-[#C4A55A]"
                                            }`}>
                                            {isSubmitting ? (
                                                <div className="w-8 h-8 border-4 border-[#C4A55A] border-t-transparent rounded-full animate-spin" />
                                            ) : (
                                                <Upload className={screenshot ? "text-[#1A2E1A]" : "text-[#D4C5A9]"} size={32} />
                                            )}
                                            <p className="mt-4 font-serif text-[#1C1A16]">{screenshot ? screenshot.name : "Click to upload payment receipt"}</p>
                                            <p className="text-xs text-[#6B5E4E] italic mt-1">PNG, JPG up to 5MB</p>
                                        </div>
                                    </div>
                                </div>

                                <Button
                                    className="w-full h-14 rounded-none bg-[#1A2E1A] hover:bg-[#2C3A2E] text-white uppercase tracking-widest text-xs font-bold"
                                    onClick={handleSubmitManual}
                                    disabled={isSubmitting}
                                >
                                    {isSubmitting ? "Processing..." : "Submit Payment Proof"}
                                </Button>
                            </section>
                        )}

                        {selectedMethod === "gateway" && hasAnyAutoGateway && (
                            <section className="space-y-6 animate-in fade-in slide-in-from-top-4 duration-500">
                                <div className="p-10 bg-white border border-[#D4C5A9]/30 rounded-none text-center space-y-6 shadow-xl">
                                    <div className="w-20 h-20 bg-[#F5F0E8] rounded-full flex items-center justify-center mx-auto text-[#8B7355]">
                                        <Zap size={40} />
                                    </div>
                                    <div className="space-y-2">
                                        <h4 className="text-2xl font-serif text-[#1C1A16]">Instant Activation</h4>
                                        <p className="text-[#6B5E4E] text-sm max-w-sm mx-auto italic font-light">
                                            Pay securely using your card or bank app and get upgraded instantly.
                                        </p>
                                    </div>
                                    <div className="space-y-3 w-full max-w-sm mx-auto">
                                        {isPaystackEnabled && (
                                            <Button
                                                className="w-full h-14 bg-[#1A2E1A] hover:bg-[#2C3A2E] rounded-none text-white font-bold uppercase tracking-widest text-[10px]"
                                                onClick={() => handleGatewayCheckout("paystack")}
                                                disabled={isSubmitting}
                                            >
                                                {isSubmitting ? "Initializing..." : `Pay ₦${Number(amount || 0).toLocaleString()} with Paystack`}
                                            </Button>
                                        )}
                                        {isFlutterwaveEnabled && (
                                            <Button
                                                className="w-full h-14 bg-white border border-[#1C1A16] hover:bg-[#F5F0E8] rounded-none text-[#1C1A16] font-bold uppercase tracking-widest text-[10px]"
                                                onClick={() => handleGatewayCheckout("flutterwave")}
                                                disabled={isSubmitting}
                                            >
                                                {isSubmitting ? "Initializing..." : `Pay ₦${Number(amount || 0).toLocaleString()} with Flutterwave`}
                                            </Button>
                                        )}
                                        {isKorapayEnabled && (
                                            <Button
                                                className="w-full h-14 bg-[#2C3A2E] hover:bg-[#1A2E1A] rounded-none text-white font-bold uppercase tracking-widest text-[10px]"
                                                onClick={() => handleGatewayCheckout("korapay")}
                                                disabled={isSubmitting}
                                            >
                                                {isSubmitting ? "Initializing..." : `Pay ₦${Number(amount || 0).toLocaleString()} with Korapay`}
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </section>
                        )}
                    </div>

                    {/* Order Summary */}
                    <div className="lg:col-span-1">
                        <Card className="sticky top-32 space-y-6 p-8 border-[#D4C5A9]/30 bg-white rounded-none shadow-xl" hover={false}>
                            <h3 className="text-2xl font-serif text-[#1C1A16]">Order Summary</h3>
                            <div className="space-y-4">
                                <div className="flex justify-between text-sm">
                                    <span className="text-[#6B5E4E]">{selectedTier?.name} Plan</span>
                                    <span className="font-bold text-[#1C1A16]">₦{Number(amount || 0).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-[#6B5E4E]">Duration</span>
                                    <span className="font-bold text-[#1C1A16]">{billingCycle === "yearly" ? "1 year" : `1 ${selectedTier?.period || "month"}`}</span>
                                </div>
                                <hr className="border-[#D4C5A9]/30" />
                                <div className="flex justify-between items-end">
                                    <span className="text-[#6B5E4E] font-serif italic">Total Charged</span>
                                    <span className="text-2xl font-serif text-[#1C1A16]">₦{Number(amount || 0).toLocaleString()}</span>
                                </div>
                            </div>

                            <div className="pt-4 space-y-4">
                                <p className="text-[10px] text-[#6B5E4E] leading-relaxed uppercase tracking-widest">
                                    By completing your purchase, you agree to our Terms of Service and Privacy Policy. Subscriptions renew automatically.
                                </p>
                                <div className="flex items-center gap-2 text-[#8B7355] text-[10px] font-bold uppercase tracking-widest">
                                    <CheckCircle2 size={12} />
                                    Secure SSL Encryption
                                </div>
                            </div>
                        </Card>
                    </div>
                </div>
            </div>
        </main>
    );
}

export default function PayoutPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#FAF8F3]">
                <div className="w-8 h-8 border-4 border-[#C4A55A]/30 border-t-[#C4A55A] rounded-full animate-spin" />
            </div>
        }>
            <PayoutContent />
        </Suspense>
    );
}

function Zap({ size, ...props }: any) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
    );
}
