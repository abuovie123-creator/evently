import { NextResponse } from 'next/server';
import {
    fulfillGatewaySubscriptionUpgrade,
    getGatewayRuntimeConfig,
    getSupabaseAdmin,
} from '@/lib/server/gateways';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const verifHash = req.headers.get('verif-hash');
        const { webhookSecret } = await getGatewayRuntimeConfig('flutterwave');

        if (webhookSecret && verifHash && verifHash !== webhookSecret) {
            return NextResponse.json({ error: 'Invalid Flutterwave signature' }, { status: 401 });
        }

        const payload = await req.json();
        const status = payload.data?.status || payload.status;

        // Ensure successful payment criteria
        if (status === 'success' || status === 'successful') {
            // Extract the metadata attached during checkout initialization for Flutterwave
            const profile_id = payload.data?.customer?.email || payload.data?.meta?.profile_id;
            const tier_id = payload.data?.meta?.tier_id;
            const cycle = payload.data?.meta?.cycle === 'yearly' ? 'yearly' : 'monthly';
            const amount = Number(payload.data?.amount || 0);

            if (!profile_id || !tier_id) {
                console.error("Webhook missing metadata bounds");
                return NextResponse.json({ error: "Invalid metadata keyings" }, { status: 400 });
            }

            // Fetch actual ID from email if it's the only bound returned
            let finalProfileId = profile_id;
            if (typeof profile_id === 'string' && profile_id.includes('@')) {
                const supabaseAdmin = getSupabaseAdmin();
                if (supabaseAdmin) {
                    const { data: userLink } = await supabaseAdmin.from('profiles').select('id').eq('email', profile_id).single();
                    if (userLink) finalProfileId = userLink.id;
                }
            }

            await fulfillGatewaySubscriptionUpgrade({
                profileId: finalProfileId,
                tierId: tier_id,
                cycle,
                amount,
                method: 'flutterwave',
                referencePrefix: 'gateway_fw_generated',
            });

            return NextResponse.json({ message: "Webhook successfully executed and plan upgraded" }, { status: 200 });
        }

        return NextResponse.json({ message: "Payment not marked as successful" }, { status: 400 });

    } catch (error: any) {
        console.error("Flutterwave Webhook Handling Error:", error);
        return NextResponse.json({ error: "Failed digesting webhook payload" }, { status: 500 });
    }
}
