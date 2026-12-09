import { NextResponse } from 'next/server';
import { getGatewayRuntimeConfig } from '@/lib/server/gateways';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const { tierId, amount, cycle, userId, email } = await req.json();
        const billingCycle = cycle === 'yearly' ? 'yearly' : 'monthly';
        const origin = new URL(req.url).origin;

        // 1. Gateway Enable & Secret Key Check
        const { enabled, secretKey } = await getGatewayRuntimeConfig('paystack');
        if (!enabled) {
            return NextResponse.json(
                { error: "Paystack is currently disabled by the administrator." },
                { status: 403 }
            );
        }
        if (!secretKey) {
            // For Sandbox/Demo mode if key is missing, mock success
            console.warn("PAYSTACK_SECRET_KEY not found. Operating in mock mode.");
            return NextResponse.json({
                authorizationUrl: `${origin}/payout/success?gateway=paystack&tier=${tierId}&cycle=${billingCycle}&amount=${amount || 0}`
            });
        }

        const params = JSON.stringify({
            email,
            amount: Number(amount) * 100, // Paystack operates in kobo
            callback_url: `${origin}/payout/success?gateway=paystack&tier=${tierId}&cycle=${billingCycle}&amount=${amount || 0}`,
            metadata: {
                custom_fields: [
                    {
                        display_name: "Planner Profile ID",
                        variable_name: "profile_id",
                        value: userId
                    },
                    {
                        display_name: "Tier Upgrade ID",
                        variable_name: "tier_id",
                        value: tierId
                    },
                    {
                        display_name: "Billing Cycle",
                        variable_name: "billing_cycle",
                        value: billingCycle
                    }
                ]
            }
        });

        const response = await fetch('https://api.paystack.co/transaction/initialize', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${secretKey}`,
                'Content-Type': 'application/json'
            },
            body: params
        });

        const data = await response.json();

        if (!data.status) {
            throw new Error(data.message);
        }

        return NextResponse.json({ authorizationUrl: data.data.authorization_url });

    } catch (error: any) {
        console.error("Paystack Init Error:", error);
        return NextResponse.json({ error: error.message || "Failed to initialize standard checkout block" }, { status: 500 });
    }
}
