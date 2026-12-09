export type AutoGatewayId = "paystack" | "flutterwave" | "korapay";
export type GatewayId = AutoGatewayId | "manual";

export interface AutoGatewayConfig {
    enabled: boolean;
    publicKey: string;
    secretKey: string;
    webhookSecret: string;
}

export interface ManualGatewayConfig {
    enabled: boolean;
    bankName: string;
    accountNumber: string;
    accountName: string;
    additionalInfo: string;
}

export interface GatewayKeysConfig {
    paystack: AutoGatewayConfig;
    flutterwave: AutoGatewayConfig;
    korapay: AutoGatewayConfig;
    manual: ManualGatewayConfig;
}

export const DEFAULT_GATEWAY_KEYS: GatewayKeysConfig = {
    paystack: { enabled: true, publicKey: "", secretKey: "", webhookSecret: "" },
    flutterwave: { enabled: true, publicKey: "", secretKey: "", webhookSecret: "" },
    korapay: { enabled: true, publicKey: "", secretKey: "", webhookSecret: "" },
    manual: { enabled: true, bankName: "", accountNumber: "", accountName: "", additionalInfo: "" },
};

export function normalizeGatewayKeys(raw: any): GatewayKeysConfig {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
        paystack: {
            ...DEFAULT_GATEWAY_KEYS.paystack,
            ...(src.paystack || {}),
            enabled: src.paystack?.enabled ?? true,
        },
        flutterwave: {
            ...DEFAULT_GATEWAY_KEYS.flutterwave,
            ...(src.flutterwave || {}),
            enabled: src.flutterwave?.enabled ?? true,
        },
        korapay: {
            ...DEFAULT_GATEWAY_KEYS.korapay,
            ...(src.korapay || {}),
            enabled: src.korapay?.enabled ?? true,
        },
        manual: {
            ...DEFAULT_GATEWAY_KEYS.manual,
            ...(src.manual || {}),
            enabled: src.manual?.enabled ?? true,
        },
    };
}
