import { NextResponse } from 'next/server';
import crypto from 'crypto';
import {
    fulfillGatewaySubscriptionUpgrade,
    getGatewayRuntimeConfig,
} from '@/lib/server/gateways';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const rawBody = await req.text();
        const payload = JSON.parse(rawBody);
        const signature = req.headers.get('x-paystack-signature');

        const { secretKey, webhookSecret } = await getGatewayRuntimeConfig('paystack');
        const hmacKey = webhookSecret || secretKey;

        if (hmacKey && signature) {
            const expected = crypto
                .createHmac('sha512', hmacKey)
                .update(rawBody)
                .digest('hex');

            if (expected !== signature) {
                return NextResponse.json({ error: 'Invalid Paystack signature' }, { status: 401 });
            }
        }

        const status = payload.data?.status || payload.status;

        // Ensure successful payment criteria
        if (status === 'success' || status === 'successful') {
            // Extract the metadata attached during checkout initialization
            const profile_id = payload.data?.metadata?.custom_fields?.[0]?.value || payload.data?.meta?.profile_id;
            const tier_id = payload.data?.metadata?.custom_fields?.[1]?.value || payload.data?.meta?.tier_id;
            const cycle = (payload.data?.metadata?.custom_fields?.[2]?.value || payload.data?.meta?.cycle) === 'yearly' ? 'yearly' : 'monthly';
            const amount = payload.data?.amount;

            if (!profile_id || !tier_id) {
                console.error("Webhook missing metadata bounds");
                return NextResponse.json({ error: "Invalid metadata" }, { status: 400 });
            }

            const nairaAmount = amount ? Number(amount) / 100 : 0;

            await fulfillGatewaySubscriptionUpgrade({
                profileId: profile_id,
                tierId: tier_id,
                cycle,
                amount: nairaAmount,
                method: 'paystack',
                referencePrefix: 'gateway_auto_generated',
            });

            // Return 200 OK exclusively to prevent gateway retries
            return NextResponse.json({ message: "Webhook successfully executed and plan upgraded" }, { status: 200 });
        }

        return NextResponse.json({ message: "Payment not marked as successful" }, { status: 400 });

    } catch (error: any) {
        console.error("Paystack Webhook Handling Error:", error);
        return NextResponse.json({ error: "Failed digesting webhook payload" }, { status: 500 });
    }
}
