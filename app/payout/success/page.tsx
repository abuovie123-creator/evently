"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { CheckCircle2, ArrowRight, Loader2, PartyPopper, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { normalizePlanId, getTierCapabilities } from "@/lib/plans";

function SuccessContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const tierIdParam = searchParams.get('tier');
    const tierId = tierIdParam ? normalizePlanId(tierIdParam) : null;
    const gateway = searchParams.get('gateway') || 'gateway';
    const cycle = searchParams.get('cycle') === 'yearly' ? 'yearly' : 'monthly';
    const amountParam = Number(searchParams.get('amount') || 0);

    const [isUpgrading, setIsUpgrading] = useState(true);
    const [upgradeError, setUpgradeError] = useState<string | null>(null);
    const [isRenewal, setIsRenewal] = useState(false);

    useEffect(() => {
        const upgradeSandboxAccount = async () => {
            if (!tierId) {
                setIsUpgrading(false);
                return;
            }

            const supabase = createClient();
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) {
                setUpgradeError("Please sign in to finalize your upgrade.");
                setIsUpgrading(false);
                return;
            }

            const { data: existingProfile } = await supabase
                .from('profiles')
                .select('plan_id, subscription_end_date')
                .eq('id', session.user.id)
                .single();

            const currentActiveTier = normalizePlanId(existingProfile?.plan_id, existingProfile?.subscription_end_date);
            const renewingSameTier =
                currentActiveTier === tierId &&
                existingProfile?.subscription_end_date &&
                new Date(existingProfile.subscription_end_date).getTime() > Date.now();

            setIsRenewal(!!renewingSameTier);

            const baseDate = renewingSameTier && existingProfile?.subscription_end_date
                ? new Date(existingProfile.subscription_end_date)
                : new Date();

            if (cycle === 'yearly') {
                baseDate.setFullYear(baseDate.getFullYear() + 1);
            } else {
                baseDate.setMonth(baseDate.getMonth() + 1);
            }

            const { error } = await supabase
                .from('profiles')
                .update({
                    plan_id: tierId,
                    subscription_status: 'active',
                    subscription_end_date: baseDate.toISOString()
                })
                .eq('id', session.user.id);

            if (error) {
                setUpgradeError("Could not update your plan automatically. Please contact support.");
                setIsUpgrading(false);
                return;
            }

            // Ensure transaction history is recorded even in sandbox/demo mode (avoid duplicating webhook rows)
            if (amountParam > 0) {
                const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
                const { data: recentTx } = await supabase
                    .from('transactions')
                    .select('id')
                    .eq('profile_id', session.user.id)
                    .eq('amount', amountParam)
                    .gte('created_at', twoMinutesAgo)
                    .limit(1);

                if (!recentTx || recentTx.length === 0) {
                    await supabase.from('transactions').insert({
                        profile_id: session.user.id,
                        amount: amountParam,
                        status: 'completed',
                        method: gateway,
                        plan_name: `${tierId.toUpperCase()} (${cycle})`
                    });
                }
            }

            setIsUpgrading(false);
        };

        const timer = setTimeout(() => {
            upgradeSandboxAccount();
        }, 1200);

        return () => clearTimeout(timer);
    }, [tierId, cycle, gateway, amountParam]);

    if (isUpgrading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-[#FAF8F3] text-[#1C1A16]">
                <Loader2 className="animate-spin text-[#C4A55A] w-12 h-12 mb-6" />
                <h2 className="text-2xl font-serif animate-pulse">Finalizing your upgrade...</h2>
                <p className="text-[#6B5E4E] italic mt-2">Please do not close this window.</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF8F3] text-[#1C1A16] relative overflow-hidden">
            {/* Background Effects */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-[#D4C5A9]/10 rounded-full blur-[100px] opacity-50 pointer-events-none" />

            <Card className="max-w-lg w-full p-8 md:p-12 text-center space-y-8 bg-white border border-[#D4C5A9]/30 shadow-2xl relative z-10 animate-in fade-in zoom-in-95 duration-500 rounded-none" hover={false}>
                <div className="w-24 h-24 bg-[#F5F0E8] rounded-full flex items-center justify-center mx-auto relative shadow-xl">
                    <CheckCircle2 size={48} className="text-[#8B7355]" />
                    <div className="absolute -top-2 -right-2 bg-white border border-[#D4C5A9]/30 p-2 rounded-full shadow-lg">
                        <PartyPopper size={20} className="text-[#C4A55A]" />
                    </div>
                </div>

                <div className="space-y-4">
                    <h1 className="text-4xl font-serif text-[#1C1A16]">
                        {upgradeError ? "Upgrade Pending" : isRenewal ? "Plan Renewed!" : "Payment Successful!"}
                    </h1>
                    <p className="text-[#6B5E4E] text-sm max-w-sm mx-auto italic leading-relaxed">
                        {upgradeError ? (
                            upgradeError
                        ) : (
                            <>
                                Your account is now active on the <strong className="text-[#1C1A16] uppercase font-bold not-italic">{tierId}</strong> tier ({cycle}) via {gateway}.
                            </>
                        )}
                    </p>
                </div>

                {!upgradeError && tierId && (() => {
                    const caps = getTierCapabilities(tierId);
                    const unlocked = [
                        caps.imageLimit === -1 ? "Unlimited portfolio images" : `${caps.imageLimit} portfolio images`,
                        caps.hasVerifiedBadge ? "Verified planner badge" : null,
                        caps.hasTopPlacement ? "Top directory placement guaranteed" : caps.hasFeaturedListing ? "Featured directory listing" : null,
                        caps.hasAnalytics ? "Advanced analytics dashboard" : null,
                        caps.hasCustomBranding ? "Custom profile branding" : null,
                        caps.hasSocialIntegration ? "Social media integration" : null,
                        caps.hasPrioritySupport ? "24/7 Priority support & Account Manager" : null,
                    ].filter(Boolean) as string[];

                    return (
                        <div className="text-left bg-[#FAF8F3] border border-[#D4C5A9]/30 p-5 space-y-2.5">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-[#8B7355]">Active Tier Benefits</p>
                            <div className="grid grid-cols-1 gap-2">
                                {unlocked.map((feat) => (
                                    <div key={feat} className="flex items-center gap-2 text-xs text-[#1C1A16]">
                                        <Check size={13} className="text-[#8B7355] shrink-0" />
                                        <span>{feat}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                })()}

                <div className="pt-8 border-t border-[#D4C5A9]/30 space-y-4">
                    <Button
                        onClick={() => router.push('/dashboard/planner')}
                        className="w-full h-14 bg-[#1A2E1A] hover:bg-[#2C3A2E] text-white font-bold rounded-none flex items-center justify-center gap-2 uppercase tracking-widest text-[10px]"
                    >
                        Go to your Dashboard <ArrowRight size={14} />
                    </Button>
                </div>
            </Card>
        </div>
    );
}

export default function PayoutSuccessPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-[#FAF8F3] text-[#1C1A16]">
                <Loader2 className="animate-spin text-[#C4A55A] w-12 h-12 mb-6" />
            </div>
        }>
            <SuccessContent />
        </Suspense>
    );
}
