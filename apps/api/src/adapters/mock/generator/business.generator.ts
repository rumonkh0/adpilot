import {
  AnnotationDomain,
  CustomerDomain,
  OrderDomain,
  TouchPointDomain,
} from '../../../domain';
import { MOCK_ACCOUNTS, PLANTED_STORIES } from './planted-stories';
import { SeededRng } from './prng';

export interface GeneratedBusinessData {
  readonly customers: CustomerDomain[];
  readonly orders: OrderDomain[];
  readonly annotations: AnnotationDomain[];
}

const COUNTRIES = ['BD', 'US', 'GB', 'CA', 'AE'] as const;
const GOOGLE_CAMPAIGN_IDS = [
  'google-cmp-01',
  'google-cmp-02',
  'google-cmp-04',
  'google-cmp-05',
  'google-cmp-08',
] as const;
const META_CAMPAIGN_IDS = [
  'meta-cmp-01',
  'meta-cmp-02',
  'meta-cmp-03',
  'meta-cmp-04',
  'meta-cmp-09',
] as const;

export function generateBusinessData(
  dates: readonly string[],
  rng: SeededRng,
): GeneratedBusinessData {
  const customers: CustomerDomain[] = [];
  const orders: OrderDomain[] = [];
  const seenCustomers = new Set<string>();

  let orderCounter = 1;
  let nextNewCustomerIdx = 1;

  for (let dayIdx = 0; dayIdx < dates.length; dayIdx += 1) {
    const date = dates[dayIdx]!;
    const isDoubleClaimSpike = date === PLANTED_STORIES.DOUBLE_CLAIM_SPIKE_DATE;
    const isEidSpike = date === PLANTED_STORIES.EID_SALE_DATE;

    // ~55 orders/day -> ~20,000 orders across 365 days
    const baseOrdersToday = isDoubleClaimSpike ? 95 : isEidSpike ? 88 : rng.int(48, 62);

    for (let oi = 0; oi < baseOrdersToday; oi += 1) {
      const hour = String(rng.int(0, 23)).padStart(2, '0');
      const minute = String(rng.int(0, 59)).padStart(2, '0');
      const orderedAt = `${date}T${hour}:${minute}:00.000Z`;

      // ~60% new customers, ~40% returning customers (once pool exists)
      const isNewCustomer = nextNewCustomerIdx <= 50 || rng.chance(0.58);
      let customerExternalId: string;
      if (isNewCustomer) {
        customerExternalId = `cust-${String(nextNewCustomerIdx).padStart(6, '0')}`;
        nextNewCustomerIdx += 1;
      } else {
        const existingIdx = rng.int(1, nextNewCustomerIdx - 1);
        customerExternalId = `cust-${String(existingIdx).padStart(6, '0')}`;
      }

      const revenueUsd = rng.float(28, 125);
      const revenueMicros = BigInt(Math.round(revenueUsd * 1_000_000));

      const touchpoints: TouchPointDomain[] = [];
      let acquisitionChannel = 'organic';
      let utmSource: string | null = null;
      let utmCampaign: string | null = null;

      // Planted Story #5: Double-claimed orders (both Google Ads and Meta Ads touchpoints)
      const forceDoubleClaim = isDoubleClaimSpike && oi < 45;
      const roll = rng.next();

      if (forceDoubleClaim || roll < 0.14) {
        const metaCmp = rng.pick(META_CAMPAIGN_IDS);
        const googleCmp = rng.pick(GOOGLE_CAMPAIGN_IDS);
        touchpoints.push(
          {
            channel: 'meta_ads',
            platform: 'META',
            campaignExternalId: metaCmp,
            touchType: rng.chance(0.65) ? 'CLICK' : 'VIEW',
            touchedAt: `${date}T04:15:00.000Z`,
            position: 1,
          },
          {
            channel: 'google_ads',
            platform: 'GOOGLE',
            campaignExternalId: googleCmp,
            touchType: 'CLICK',
            touchedAt: orderedAt,
            position: 2,
          },
        );
        acquisitionChannel = 'meta_ads';
        utmSource = 'google';
        utmCampaign = googleCmp;
      } else if (roll < 0.54) {
        const googleCmp = rng.pick(GOOGLE_CAMPAIGN_IDS);
        touchpoints.push({
          channel: 'google_ads',
          platform: 'GOOGLE',
          campaignExternalId: googleCmp,
          touchType: 'CLICK',
          touchedAt: orderedAt,
          position: 1,
        });
        acquisitionChannel = 'google_ads';
        utmSource = 'google';
        utmCampaign = googleCmp;
      } else if (roll < 0.84) {
        const metaCmp = rng.pick(META_CAMPAIGN_IDS);
        touchpoints.push({
          channel: 'meta_ads',
          platform: 'META',
          campaignExternalId: metaCmp,
          touchType: 'CLICK',
          touchedAt: orderedAt,
          position: 1,
        });
        acquisitionChannel = 'meta_ads';
        utmSource = 'meta';
        utmCampaign = metaCmp;
      } else if (roll < 0.94) {
        touchpoints.push({
          channel: 'organic',
          platform: null,
          campaignExternalId: null,
          touchType: 'CLICK',
          touchedAt: orderedAt,
          position: 1,
        });
        acquisitionChannel = 'organic';
        utmSource = 'organic';
      } else {
        touchpoints.push({
          channel: 'direct',
          platform: null,
          campaignExternalId: null,
          touchType: 'CLICK',
          touchedAt: orderedAt,
          position: 1,
        });
        acquisitionChannel = 'direct';
      }

      if (!seenCustomers.has(customerExternalId)) {
        seenCustomers.add(customerExternalId);
        customers.push({
          externalId: customerExternalId,
          firstOrderAt: orderedAt,
          acquisitionChannel,
          country: rng.pick(COUNTRIES),
        });
      }

      orders.push({
        externalId: `ord-${String(orderCounter).padStart(6, '0')}`,
        customerExternalId,
        orderedAt,
        revenueMicros,
        currency: MOCK_ACCOUNTS.CURRENCY,
        isNewCustomer,
        utmSource,
        utmCampaign,
        touchpoints,
      });
      orderCounter += 1;
    }
  }

  const annotations: AnnotationDomain[] = [
    {
      date: PLANTED_STORIES.EID_SALE_DATE,
      text: 'Eid Sale campaign launch',
      platform: null,
    },
    {
      date: PLANTED_STORIES.DOUBLE_CLAIM_SPIKE_DATE,
      text: 'Winter promo cross-channel push (Meta + Google overlap)',
      platform: null,
    },
    {
      date: PLANTED_STORIES.TRACKING_BROKEN_DATE,
      text: 'Checkout GTM container deploy (conversion tracking outage)',
      platform: null,
    },
  ];

  return {
    customers,
    orders,
    annotations,
  };
}
