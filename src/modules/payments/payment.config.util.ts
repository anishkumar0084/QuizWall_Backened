import type { GemPackConfig, SubscriptionPlanConfig } from './payment.types';

export const DEFAULT_GEM_PACKS: GemPackConfig[] = [
  { id: 'gems_80', gems: 80, priceInr: 49, label: '80 Gems' },
  { id: 'gems_500', gems: 500, priceInr: 249, label: '500 Gems' },
  { id: 'gems_1200', gems: 1200, priceInr: 499, label: '1200 Gems' },
];

export const DEFAULT_PLANS: SubscriptionPlanConfig[] = [
  { id: 'premium_monthly', name: 'Premium', priceInr: 99, durationDays: 30, planType: 'premium' },
  { id: 'pro_monthly', name: 'Pro', priceInr: 199, durationDays: 30, planType: 'pro' },
];

export function parseGemPacks(raw: unknown): GemPackConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_GEM_PACKS;
  const packs: GemPackConfig[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = String(o.id ?? '').trim();
    const gems = Number(o.gems);
    const priceInr = Number(o.priceInr);
    if (!id || !Number.isFinite(gems) || gems < 1 || !Number.isFinite(priceInr) || priceInr < 1) continue;
    packs.push({
      id,
      gems: Math.floor(gems),
      priceInr: Math.floor(priceInr),
      label: typeof o.label === 'string' ? o.label : undefined,
      playProductId: typeof o.playProductId === 'string' ? o.playProductId.trim() : undefined,
      appStoreProductId: typeof o.appStoreProductId === 'string' ? o.appStoreProductId.trim() : undefined,
    });
  }
  return packs.length > 0 ? packs : DEFAULT_GEM_PACKS;
}

export function parsePlans(raw: unknown): SubscriptionPlanConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_PLANS;
  const plans: SubscriptionPlanConfig[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = String(o.id ?? '').trim();
    const name = String(o.name ?? '').trim();
    const priceInr = Number(o.priceInr);
    const durationDays = Number(o.durationDays);
    const planType = o.planType === 'pro' ? 'pro' : 'premium';
    if (!id || !name || !Number.isFinite(priceInr) || priceInr < 1 || !Number.isFinite(durationDays) || durationDays < 1) {
      continue;
    }
    plans.push({
      id,
      name,
      priceInr: Math.floor(priceInr),
      durationDays: Math.floor(durationDays),
      planType,
      playProductId: typeof o.playProductId === 'string' ? o.playProductId.trim() : undefined,
      appStoreProductId: typeof o.appStoreProductId === 'string' ? o.appStoreProductId.trim() : undefined,
    });
  }
  return plans.length > 0 ? plans : DEFAULT_PLANS;
}
