export type PlanTierId = "starter" | "pro" | "elite";

export const TIER_ORDER: Record<PlanTierId, number> = {
    starter: 1,
    pro: 2,
    elite: 3,
};

export interface PlatformPlan {
    id: string;
    name: string;
    price: string | number;
    period?: string;
    features?: string[];
    imageLimit?: number;
}

export interface TierCapabilities {
    tierId: PlanTierId;
    isPro: boolean;
    isElite: boolean;
    isProOrElite: boolean;
    imageLimit: number; // -1 means unlimited
    hasVerifiedBadge: boolean;
    hasFeaturedListing: boolean;
    hasTopPlacement: boolean;
    hasAnalytics: boolean;
    hasDirectMessaging: boolean;
    hasReviewShowcase: boolean;
    hasSocialIntegration: boolean;
    hasCustomBranding: boolean;
    hasAlbumSharing: boolean;
    hasPrioritySupport: boolean;
    hasDedicatedManager: boolean;
}

export function normalizePlanId(planId?: string | null, subscriptionEndDate?: string | null): PlanTierId {
    const raw = (planId || "starter").toLowerCase().trim();
    const normalized: PlanTierId =
        raw === "elite" ? "elite" :
        raw === "pro" || raw === "professional" ? "pro" :
        "starter";

    if (normalized !== "starter" && subscriptionEndDate) {
        const endMs = new Date(subscriptionEndDate).getTime();
        if (!Number.isNaN(endMs) && endMs < Date.now()) {
            return "starter";
        }
    }

    return normalized;
}

export function getTierPriorityRank(planId?: string | null, subscriptionEndDate?: string | null): number {
    const tier = normalizePlanId(planId, subscriptionEndDate);
    return TIER_ORDER[tier];
}

export function sortPlansByTier<T extends { id: string }>(plans: T[]): T[] {
    return [...plans].sort((a, b) => {
        const rankA = TIER_ORDER[normalizePlanId(a.id)];
        const rankB = TIER_ORDER[normalizePlanId(b.id)];
        return rankA - rankB;
    });
}

export function getNextUpgradeTier(currentPlanId?: string | null, subscriptionEndDate?: string | null): PlanTierId | null {
    const current = normalizePlanId(currentPlanId, subscriptionEndDate);
    if (current === "starter") return "pro";
    if (current === "pro") return "elite";
    return null;
}

export function getPlanImageLimit(plan?: PlatformPlan | null, fallbackTierId: PlanTierId = "starter"): number {
    if (plan?.imageLimit !== undefined && plan?.imageLimit !== null) {
        return Number(plan.imageLimit);
    }
    const id = (plan?.id || fallbackTierId).toLowerCase();
    if (id === "elite") return -1;
    if (id === "pro" || id === "professional") return 25;
    return 5;
}

export function getTierCapabilities(
    planId?: string | null,
    subscriptionEndDate?: string | null,
    planConfig?: PlatformPlan | null
): TierCapabilities {
    const tierId = normalizePlanId(planId, subscriptionEndDate);
    const isElite = tierId === "elite";
    const isPro = tierId === "pro";
    const isProOrElite = isPro || isElite;
    const featuresLower = (planConfig?.features || []).map((f) => f.toLowerCase());

    return {
        tierId,
        isPro,
        isElite,
        isProOrElite,
        imageLimit: getPlanImageLimit(planConfig, tierId),
        hasVerifiedBadge: isProOrElite || featuresLower.some((f) => f.includes("verified")),
        hasFeaturedListing: isProOrElite || featuresLower.some((f) => f.includes("featured")),
        hasTopPlacement: isElite || featuresLower.some((f) => f.includes("top placement")),
        hasAnalytics: isProOrElite || featuresLower.some((f) => f.includes("analytics")),
        hasDirectMessaging: isProOrElite || featuresLower.some((f) => f.includes("messaging")),
        hasReviewShowcase: isProOrElite || featuresLower.some((f) => f.includes("review")),
        hasSocialIntegration: isElite || featuresLower.some((f) => f.includes("social")),
        hasCustomBranding: isElite || featuresLower.some((f) => f.includes("branding")),
        hasAlbumSharing: isElite || featuresLower.some((f) => f.includes("album sharing")),
        hasPrioritySupport: isElite || featuresLower.some((f) => f.includes("priority support")),
        hasDedicatedManager: isElite || featuresLower.some((f) => f.includes("account manager")),
    };
}
