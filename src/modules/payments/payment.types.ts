export type GemPackConfig = {
  id: string;
  gems: number;
  priceInr: number;
  label?: string;
  playProductId?: string;
  appStoreProductId?: string;
};

export type SubscriptionPlanConfig = {
  id: string;
  name: string;
  priceInr: number;
  durationDays: number;
  planType: 'premium' | 'pro';
  playProductId?: string;
  appStoreProductId?: string;
};

export type PaymentProductType = 'gem_pack' | 'subscription';

export type PaymentOrderStatus = 'created' | 'paid' | 'failed';

export type PaymentStatusResponse = {
  isPremium: boolean;
  premiumPlan: string | null;
  premiumUntil: string | null;
  inGracePeriod?: boolean;
  paymentsTestMode: boolean;
  razorpayEnabled: boolean;
  googlePlayIapEnabled: boolean;
  appleIapEnabled: boolean;
};

export type CreateOrderResponse = {
  orderId: string;
  razorpayOrderId: string | null;
  amountPaise: number;
  currency: string;
  productType: PaymentProductType;
  productId: string;
  checkoutUrl: string | null;
  keyId: string | null;
  testMode: boolean;
};
