import { createClient } from '@supabase/supabase-js';
import { AutoGatewayId, normalizeGatewayKeys } from '@/lib/gateways';

const ENV_SECRET_MAP: Record<AutoGatewayId, string> = {
    paystack: 'PAYSTACK_SECRET_KEY',
    flutterwave: 'FLUTTERWAVE_SECRET_KEY',
    korapay: 'KORAPAY_SECRET_KEY',
};

const ENV_WEBHOOK_MAP: Record<AutoGatewayId, string> = {
    paystack: 'PAYSTACK_WEBHOOK_SECRET',
    flutterwave: 'FLUTTERWAVE_WEBHOOK_SECRET',
    korapay: 'KORAPAY_WEBHOOK_SECRET',
};

export function getSupabaseAdmin() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key);
}

export async function getGatewayRuntimeConfig(gateway: AutoGatewayId) {
    const admin = getSupabaseAdmin();
    let enabled = true;
    let secretKey = process.env[ENV_SECRET_MAP[gateway]] || '';
    let webhookSecret = process.env[ENV_WEBHOOK_MAP[gateway]] || '';

    if (admin) {
        const { data } = await admin
            .from('platform_settings')
            .select('gateway_keys')
            .eq('id', 'default')
            .single();

        if (data?.gateway_keys) {
            const normalized = normalizeGatewayKeys(data.gateway_keys);
            const gwConfig = normalized[gateway];
            enabled = gwConfig.enabled !== false;
            if (gwConfig.secretKey?.trim()) {
                secretKey = gwConfig.secretKey.trim();
            }
            if (gwConfig.webhookSecret?.trim()) {
                webhookSecret = gwConfig.webhookSecret.trim();
            }
        }
    }

    return {
        enabled,
        secretKey,
        webhookSecret,
    };
}

export async function fulfillGatewaySubscriptionUpgrade(params: {
    profileId: string;
    tierId: string;
    cycle: 'monthly' | 'yearly';
    amount: number;
    method: AutoGatewayId;
    referencePrefix: string;
}) {
    const admin = getSupabaseAdmin();
    if (!admin) {
        throw new Error('Supabase admin credentials are not configured');
    }

    const { profileId, tierId, cycle, amount, method, referencePrefix } = params;

    const { data: existingProfile } = await admin
        .from('profiles')
        .select('plan_id, subscription_end_date')
        .eq('id', profileId)
        .single();

    const baseDate =
        existingProfile?.plan_id === tierId &&
        existingProfile?.subscription_end_date &&
        new Date(existingProfile.subscription_end_date).getTime() > Date.now()
            ? new Date(existingProfile.subscription_end_date)
            : new Date();

    if (cycle === 'yearly') {
        baseDate.setFullYear(baseDate.getFullYear() + 1);
    } else {
        baseDate.setMonth(baseDate.getMonth() + 1);
    }

    const { error: profileError } = await admin
        .from('profiles')
        .update({
            plan_id: tierId,
            subscription_status: 'active',
            subscription_end_date: baseDate.toISOString(),
        })
        .eq('id', profileId);

    if (profileError) throw profileError;

    await admin.from('transactions').insert({
        profile_id: profileId,
        amount,
        status: 'completed',
        method,
        plan_name: `${String(tierId).toUpperCase()} (${cycle})`,
    });

    const { error: ledgerError } = await admin.from('bank_transfers').insert({
        profile_id: profileId,
        amount,
        target_tier: tierId,
        status: 'approved',
        screenshot_url: `${referencePrefix}_${Date.now()}`,
    });

    if (ledgerError) throw ledgerError;
}
