import { NextResponse } from 'next/server';
import crypto from 'crypto';
import {
    fulfillGatewaySubscriptionUpgrade,
    getGatewayRuntimeConfig,
    getSupabaseAdmin,
} from '@/lib/server/gateways';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const rawBody = await req.text();
        const payload = JSON.parse(rawBody);
        const signature = req.headers.get('x-korapay-signature');

        const { secretKey, webhookSecret } = await getGatewayRuntimeConfig('korapay');
        const hmacKey = webhookSecret || secretKey;

        if (hmacKey && signature) {
            const expected = crypto
                .createHmac('sha256', hmacKey)
                .update(JSON.stringify(payload.data ?? {}))
                .digest('hex');

            if (expected !== signature) {
                return NextResponse.json({ error: 'Invalid Korapay signature' }, { status: 401 });
            }
        }

        const event = payload.event;
        const status = payload.data?.status || payload.status;

        if (event === 'charge.success' || status === 'success' || status === 'successful') {
            const profileIdRaw = payload.data?.metadata?.profile_id || payload.data?.customer?.email;
            const tierId = payload.data?.metadata?.tier_id;
            const cycle = payload.data?.metadata?.cycle === 'yearly' ? 'yearly' : 'monthly';
            const amount = Number(payload.data?.amount || 0);

            if (!profileIdRaw || !tierId) {
                console.error('Korapay webhook missing metadata bounds');
                return NextResponse.json({ error: 'Invalid metadata' }, { status: 400 });
            }

            let finalProfileId = profileIdRaw;
            if (typeof profileIdRaw === 'string' && profileIdRaw.includes('@')) {
                const admin = getSupabaseAdmin();
                if (admin) {
                    const { data: userLink } = await admin
                        .from('profiles')
                        .select('id')
                        .eq('email', profileIdRaw)
                        .single();
                    if (userLink) finalProfileId = userLink.id;
                }
            }

            await fulfillGatewaySubscriptionUpgrade({
                profileId: finalProfileId,
                tierId,
                cycle,
                amount,
                method: 'korapay',
                referencePrefix: 'gateway_kp_generated',
            });

            return NextResponse.json(
                { message: 'Webhook successfully executed and plan upgraded' },
                { status: 200 }
            );
        }

        return NextResponse.json({ message: 'Payment not marked as successful' }, { status: 400 });
    } catch (error: any) {
        console.error('Korapay Webhook Handling Error:', error);
        return NextResponse.json({ error: 'Failed digesting webhook payload' }, { status: 500 });
    }
}
