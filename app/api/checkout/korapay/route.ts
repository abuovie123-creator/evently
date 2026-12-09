import { NextResponse } from 'next/server';
import { getGatewayRuntimeConfig } from '@/lib/server/gateways';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const { tierId, amount, cycle, userId, email, name } = await req.json();
        const billingCycle = cycle === 'yearly' ? 'yearly' : 'monthly';
        const origin = new URL(req.url).origin;

        const { enabled, secretKey } = await getGatewayRuntimeConfig('korapay');
        if (!enabled) {
            return NextResponse.json(
                { error: 'Korapay is currently disabled by the administrator.' },
                { status: 403 }
            );
        }

        if (!secretKey) {
            console.warn('KORAPAY_SECRET_KEY not found. Operating in mock mode.');
            return NextResponse.json({
                authorizationUrl: `${origin}/payout/success?gateway=korapay&tier=${tierId}&cycle=${billingCycle}&amount=${amount || 0}`,
            });
        }

        const reference = `kp-${userId}-${Date.now()}`;

        const response = await fetch('https://api.korapay.com/merchant/api/v1/charges/initialize', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${secretKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                amount: Number(amount),
                redirect_url: `${origin}/payout/success?gateway=korapay&tier=${tierId}&cycle=${billingCycle}&amount=${amount || 0}`,
                currency: 'NGN',
                reference,
                narration: `Evently ${String(tierId || 'pro').toUpperCase()} (${billingCycle})`,
                channels: ['card', 'bank_transfer', 'pay_with_bank'],
                default_channel: 'card',
                customer: {
                    name: name || 'Evently Planner',
                    email,
                },
                metadata: {
                    profile_id: userId,
                    tier_id: tierId,
                    cycle: billingCycle,
                },
            }),
        });

        const data = await response.json();

        if (!response.ok || !data.status || !data.data?.checkout_url) {
            throw new Error(data.message || 'Failed to initialize Korapay checkout');
        }

        return NextResponse.json({ authorizationUrl: data.data.checkout_url });
    } catch (error: any) {
        console.error('Korapay Init Error:', error);
        return NextResponse.json(
            { error: error.message || 'Failed to initialize Korapay checkout' },
            { status: 500 }
        );
    }
}
