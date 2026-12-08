"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { ArrowLeft, Check, Sparkles, Zap, Shield, CreditCard, ExternalLink } from "lucide-react";
import Link from "next/link";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { normalizePlanId, sortPlansByTier, getTierPriorityRank, getNextUpgradeTier, getTierCapabilities, PlanTierId } from "@/lib/plans";

interface PlanFeature {
    id: string;
    name: string;
    price: number | string;
    period: string;
    features: string[];
    imageLimit: number;
}

export default function PlannerBillingPage() {
    const { showToast } = useToast();
    const [isLoading, setIsLoading] = useState(true);
    const [plans, setPlans] = useState<PlanFeature[]>([]);
    const [currentPlanId, setCurrentPlanId] = useState<PlanTierId>("starter");
    const [subscriptionEndDate, setSubscriptionEndDate] = useState<string | null>(null);
    const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");

    useEffect(() => {
        const fetchBillingData = async () => {
            const supabase = createClient();
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) return;

            // Fetch global pricing plans
            const { data: settings } = await supabase
                .from('platform_settings')
                .select('subscription_plans')
                .eq('id', 'default')
                .single();

            if (settings?.subscription_plans) {
                setPlans(sortPlansByTier(settings.subscription_plans));
            }

            // Fetch user profile plan
            const { data: profile } = await supabase
                .from('profiles')
                .select('plan_id, subscription_end_date')
                .eq('id', session.user.id)
                .single();

            if (profile) {
                setCurrentPlanId(normalizePlanId(profile.plan_id, profile.subscription_end_date));
                setSubscriptionEndDate(profile.subscription_end_date);
            }

            setIsLoading(false);
        };

        fetchBillingData();
    }, []);

    if (isLoading) return <LoadingScreen message="Loading Financial Tools" />;

    const renderPlanIcon = (name: string) => {
        if (name.toLowerCase().includes("elite")) return <Sparkles size={24} className="text-purple-400" />;
        if (name.toLowerCase().includes("pro")) return <Zap size={24} className="text-yellow-400" />;
        return <Shield size={24} className="text-amber-600" />;
    };

    const currentPlanObj = plans.find((p) => normalizePlanId(p.id) === currentPlanId);
    const capabilities = getTierCapabilities(currentPlanId, subscriptionEndDate, currentPlanObj);
    const nextTier = getNextUpgradeTier(currentPlanId, subscriptionEndDate);
    const currentRank = getTierPriorityRank(currentPlanId, subscriptionEndDate);
    const daysRemaining = subscriptionEndDate
        ? Math.max(0, Math.ceil((new Date(subscriptionEndDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
        : null;

    return (
        <div className="space-y-8 animate-in fade-in duration-500 max-w-6xl mx-auto">
            <div className="flex items-center justify-between pb-6 border-b border-foreground/10">
                <div className="flex items-center gap-4">
                    <Link href="/dashboard/planner">
                        <Button variant="glass" className="h-12 w-12 rounded-3xl p-0 flex items-center justify-center border-foreground/10">
                            <ArrowLeft size={20} className="text-muted-foreground" />
                        </Button>
                    </Link>
                    <div>
                        <h1 className="text-3xl font-black tracking-tight">Billing & Plans</h1>
                        <p className="text-muted-foreground text-sm">Manage your platform subscription and limits</p>
                    </div>
                </div>
            </div>

            {/* Current Plan Overview */}
            <div className="flex flex-col md:flex-row gap-8">
                <Card className="flex-1 p-8 space-y-6 bg-gradient-to-br from-charcoal/[0.05] to-purple-600/[0.05] border-foreground/10 shadow-2xl rounded-3xl" hover={false}>
                    <div className="flex items-center justify-between flex-wrap gap-4 mb-2">
                        <div className="flex items-center gap-3">
                            <div className="p-3 bg-charcoal/5 rounded-3xl text-charcoal">
                                <CreditCard size={24} />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold">Current Subscription</h2>
                                <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Active Plan</p>
                            </div>
                        </div>
                        {daysRemaining !== null && currentPlanId !== "starter" && (
                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                                daysRemaining <= 7
                                    ? "bg-amber-500/10 text-amber-600 border-amber-500/30"
                                    : "bg-green-500/10 text-green-600 border-green-500/20"
                            }`}>
                                {daysRemaining} {daysRemaining === 1 ? "day" : "days"} remaining
                            </span>
                        )}
                    </div>

                    <div className="space-y-2">
                        <h3 className="text-4xl font-black tracking-tighter uppercase">
                            {currentPlanObj?.name || currentPlanId} Plan
                        </h3>
                        {subscriptionEndDate && currentPlanId !== "starter" ? (
                            <p className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                Renews on <strong className="text-foreground">{new Date(subscriptionEndDate).toLocaleDateString()}</strong>
                            </p>
                        ) : (
                            <p className="text-sm font-medium text-muted-foreground">Free Forever Tier</p>
                        )}
                    </div>

                    {/* Active Capabilities Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                        {[
                            { label: "Portfolio Limit", value: capabilities.imageLimit === -1 ? "Unlimited" : `${capabilities.imageLimit} images`, active: true },
                            { label: "Verified Badge", value: capabilities.hasVerifiedBadge ? "Active" : "Pro+", active: capabilities.hasVerifiedBadge },
                            { label: "Directory Boost", value: capabilities.hasTopPlacement ? "Top Placement" : capabilities.hasFeaturedListing ? "Featured" : "Standard", active: capabilities.hasFeaturedListing },
                            { label: "Social & Branding", value: capabilities.hasSocialIntegration ? "Unlocked" : "Elite", active: capabilities.hasSocialIntegration },
                        ].map((cap) => (
                            <div key={cap.label} className="p-3 rounded-2xl bg-background/60 border border-foreground/10">
                                <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">{cap.label}</p>
                                <p className={`text-xs font-black mt-1 ${cap.active ? "text-foreground" : "text-muted-foreground/60"}`}>{cap.value}</p>
                            </div>
                        ))}
                    </div>

                    <div className="pt-6 border-t border-foreground/10 flex flex-wrap gap-3">
                        <Link href={`/payout?tier=${nextTier || "elite"}&cycle=${billingCycle}`}>
                            <Button className="h-14 px-8 rounded-3xl font-black uppercase tracking-widest text-xs bg-foreground hover:bg-foreground/90 text-background shadow-xl shadow-foreground/10 transition-all w-full md:w-auto">
                                {nextTier ? `Upgrade to ${nextTier.toUpperCase()}` : "Renew Elite Plan"} <ExternalLink size={14} className="ml-2" />
                            </Button>
                        </Link>
                    </div>
                </Card>
            </div>

            {/* Pricing Tiers Table */}
            <div className="pt-8">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                    <h3 className="text-xl font-bold">Available Tiers</h3>
                    <div className="inline-flex items-center rounded-2xl border border-foreground/10 bg-background p-1">
                        {(["monthly", "yearly"] as const).map((cycle) => (
                            <button
                                key={cycle}
                                type="button"
                                onClick={() => setBillingCycle(cycle)}
                                className={`px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                                    billingCycle === cycle
                                        ? "bg-foreground text-background"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                {cycle === "yearly" ? "Yearly (-20%)" : "Monthly"}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {plans.map((plan) => {
                        const planTier = normalizePlanId(plan.id);
                        const planRank = getTierPriorityRank(planTier);
                        const isCurrent = planTier === currentPlanId;
                        const isUpgrade = planRank > currentRank;
                        const isDowngrade = planRank < currentRank;
                        const basePrice = Number(plan.price) || 0;
                        const displayPrice = basePrice === 0 ? 0 : billingCycle === "yearly" ? basePrice * 10 : basePrice;

                        return (
                            <Card
                                key={plan.id}
                                hover={false}
                                className={`p-8 relative overflow-hidden transition-all duration-300 rounded-3xl border ${isCurrent ? 'border-charcoal/30 shadow-2xl shadow-blue-500/20 bg-charcoal/[]' : 'border-foreground/5 bg-background shadow-lg'}`}
                            >
                                {isCurrent && (
                                    <div className="absolute top-0 right-0 p-4">
                                        <div className="px-3 py-1 bg-charcoal/5 text-charcoal text-[9px] font-black uppercase tracking-widest rounded-full border border-charcoal/10">
                                            Current
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-6">
                                    <div className="flex items-center gap-3">
                                        {renderPlanIcon(plan.name)}
                                        <h4 className="text-xl font-black uppercase tracking-tight">{plan.name}</h4>
                                    </div>
                                    <div className="flex items-baseline gap-1">
                                        <span className="text-4xl font-black tracking-tighter">
                                            {displayPrice === 0 ? "Free" : `₦${displayPrice.toLocaleString()}`}
                                        </span>
                                        {displayPrice > 0 && (
                                            <span className="text-sm text-muted-foreground">/{billingCycle === "yearly" ? "year" : plan.period || "month"}</span>
                                        )}
                                    </div>

                                    <ul className="space-y-4 pt-6 border-t border-foreground/10">
                                        {plan.features.map((feature, i) => (
                                            <li key={i} className="flex items-start gap-3 text-sm font-medium text-foreground/80">
                                                <div className="p-1 rounded-full bg-green-500/10 shrink-0 mt-0.5">
                                                    <Check size={12} className="text-green-500" />
                                                </div>
                                                {feature}
                                            </li>
                                        ))}
                                    </ul>

                                    {isUpgrade && basePrice > 0 && (
                                        <div className="pt-4">
                                            <Link href={`/payout?tier=${planTier}&cycle=${billingCycle}`}>
                                                <Button className="w-full rounded-2xl font-bold uppercase tracking-widest text-[10px]">
                                                    Upgrade to {plan.name}
                                                </Button>
                                            </Link>
                                        </div>
                                    )}
                                    {isCurrent && basePrice > 0 && (
                                        <div className="pt-4">
                                            <Link href={`/payout?tier=${planTier}&cycle=${billingCycle}`}>
                                                <Button variant="outline" className="w-full rounded-2xl font-bold uppercase tracking-widest text-[10px]">
                                                    Renew {plan.name}
                                                </Button>
                                            </Link>
                                        </div>
                                    )}
                                    {isDowngrade && (
                                        <div className="pt-4">
                                            <Button variant="outline" disabled className="w-full rounded-2xl font-bold uppercase tracking-widest text-[10px] opacity-60">
                                                Included in Your Plan
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </Card>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
