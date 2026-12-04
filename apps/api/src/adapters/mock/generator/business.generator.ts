import { OrderStatus } from '@adpilot/shared';
import {
  AnnotationDomain,
  CustomerDomain,
  OrderDomain,
  OrderItemDomain,
  ProductDomain,
  TouchPointDomain,
} from '../../../domain';
import { MOCK_ACCOUNTS, PLANTED_STORIES } from './planted-stories';
import { SeededRng } from './prng';

export interface GeneratedBusinessData {
  readonly products: ProductDomain[];
  readonly customers: CustomerDomain[];
  readonly orders: OrderDomain[];
  readonly annotations: AnnotationDomain[];
}

export const DEMO_PRODUCTS: readonly ProductDomain[] = [
  { sku: 'GB-LAP-001', name: 'ASUS VivoBook 15 OLED', currency: 'USD', priceMicros: 540_000_000n, unitCogsMicros: 365_000_000n, isActive: true },
  { sku: 'GB-LAP-002', name: 'Lenovo IdeaPad Slim 5', currency: 'USD', priceMicros: 480_000_000n, unitCogsMicros: 320_000_000n, isActive: true },
  { sku: 'GB-LAP-003', name: 'HP Pavilion Aero 13', currency: 'USD', priceMicros: 610_000_000n, unitCogsMicros: 410_000_000n, isActive: true },
  { sku: 'GB-LAP-004', name: 'MSI Modern 14 C13M', currency: 'USD', priceMicros: 430_000_000n, unitCogsMicros: 285_000_000n, isActive: true },
  { sku: 'GB-MON-001', name: 'LG UltraGear 27" IPS 144Hz', currency: 'USD', priceMicros: 245_000_000n, unitCogsMicros: 162_000_000n, isActive: true },
  { sku: 'GB-MON-002', name: 'ASUS TUF Gaming 24" Monitor', currency: 'USD', priceMicros: 175_000_000n, unitCogsMicros: 112_000_000n, isActive: true },
  { sku: 'GB-MON-003', name: 'Dell UltraSharp 24" USB-C', currency: 'USD', priceMicros: 220_000_000n, unitCogsMicros: 148_000_000n, isActive: true },
  { sku: 'GB-MB-001', name: 'MSI B650 Tomahawk WiFi', currency: 'USD', priceMicros: 195_000_000n, unitCogsMicros: 128_000_000n, isActive: true },
  { sku: 'GB-MB-002', name: 'ASUS PRIME B760M-A DDR5', currency: 'USD', priceMicros: 145_000_000n, unitCogsMicros: 92_000_000n, isActive: true },
  { sku: 'GB-MB-003', name: 'Gigabyte B550 AORUS Elite', currency: 'USD', priceMicros: 135_000_000n, unitCogsMicros: 84_000_000n, isActive: true },
  { sku: 'GB-GPU-001', name: 'MSI RTX 4060 Ventus 2X', currency: 'USD', priceMicros: 310_000_000n, unitCogsMicros: 218_000_000n, isActive: true },
  { sku: 'GB-SSD-001', name: 'Samsung 990 PRO 1TB NVMe', currency: 'USD', priceMicros: 98_000_000n, unitCogsMicros: 58_000_000n, isActive: true },
  { sku: 'GB-SSD-002', name: 'WD Black SN850X 1TB', currency: 'USD', priceMicros: 89_000_000n, unitCogsMicros: 52_000_000n, isActive: true },
  { sku: 'GB-RAM-001', name: 'Corsair Vengeance 16GB DDR5', currency: 'USD', priceMicros: 62_000_000n, unitCogsMicros: 34_000_000n, isActive: true },
  { sku: 'GB-KB-001', name: 'Keychron K2 Mechanical Keyboard', currency: 'USD', priceMicros: 85_000_000n, unitCogsMicros: 44_000_000n, isActive: true },
  { sku: 'GB-KB-002', name: 'Logitech MX Keys S Wireless', currency: 'USD', priceMicros: 105_000_000n, unitCogsMicros: 58_000_000n, isActive: true },
  { sku: 'GB-MOU-001', name: 'Logitech G Pro X Superlight', currency: 'USD', priceMicros: 118_000_000n, unitCogsMicros: 66_000_000n, isActive: true },
  { sku: 'GB-MOU-002', name: 'Razer DeathAdder V3 Wired', currency: 'USD', priceMicros: 65_000_000n, unitCogsMicros: 35_000_000n, isActive: true },
  { sku: 'GB-AUD-001', name: 'HyperX Cloud III Headset', currency: 'USD', priceMicros: 92_000_000n, unitCogsMicros: 49_000_000n, isActive: true },
  { sku: 'GB-NET-001', name: 'TP-Link Archer AX55 Wi-Fi 6', currency: 'USD', priceMicros: 74_000_000n, unitCogsMicros: 41_000_000n, isActive: true },
  { sku: 'GB-PWR-001', name: 'Corsair RM750e 80+ Gold PSU', currency: 'USD', priceMicros: 99_000_000n, unitCogsMicros: 57_000_000n, isActive: true },
  { sku: 'GB-ACC-001', name: 'UGREEN 100W GaN Charger', currency: 'USD', priceMicros: 48_000_000n, unitCogsMicros: 23_000_000n, isActive: true },
  { sku: 'GB-ACC-002', name: 'Anker 7-in-1 USB-C Hub', currency: 'USD', priceMicros: 38_000_000n, unitCogsMicros: 18_000_000n, isActive: true },
  { sku: 'GB-ACC-003', name: 'Cooler Master Laptop Cooling Pad', currency: 'USD', priceMicros: 34_000_000n, unitCogsMicros: 16_000_000n, isActive: true },
];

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
    const isTrackingBroken = date === PLANTED_STORIES.TRACKING_BROKEN_DATE;

    // ~55 orders/day -> ~20,000 orders across 365 days
    const baseOrdersToday = isDoubleClaimSpike
      ? 95
      : isEidSpike
        ? 88
        : isTrackingBroken
          ? 62
          : rng.int(48, 62);

    for (let oi = 0; oi < baseOrdersToday; oi += 1) {
      const hour = String(rng.int(0, 23)).padStart(2, '0');
      const minute = String(rng.int(0, 59)).padStart(2, '0');
      const orderedAt = `${date}T${hour}:${minute}:00+06:00`;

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

      const basketCount = rng.chance(0.28) ? 2 : 1;
      const items: OrderItemDomain[] = [];
      let grossRevenueMicros = 0n;
      let itemsDiscountMicros = 0n;
      let cogsMicros = 0n;

      for (let bi = 0; bi < basketCount; bi += 1) {
        // Weight toward accessories/peripherals/components on regular orders so AOV stays ~$80–$140
        const skuPool =
          rng.chance(0.18) ? DEMO_PRODUCTS.slice(0, 7) : DEMO_PRODUCTS.slice(7);
        const product = rng.pick(skuPool);
        const qty = bi === 0 && rng.chance(0.15) ? 2 : 1;
        const rawLine = product.priceMicros * BigInt(qty);
        const lineDiscount =
          rng.chance(0.24)
            ? (rawLine * BigInt(rng.int(5, 12))) / 100n
            : 0n;
        const lineNet = rawLine - lineDiscount;
        const lineCogs = product.unitCogsMicros * BigInt(qty);

        items.push({
          sku: product.sku,
          name: product.name,
          quantity: qty,
          unitPriceMicros: product.priceMicros,
          unitCogsMicros: product.unitCogsMicros,
          discountMicros: lineDiscount,
          lineNetMicros: lineNet,
          lineCogsMicros: lineCogs,
        });
        grossRevenueMicros += rawLine;
        itemsDiscountMicros += lineDiscount;
        cogsMicros += lineCogs;
      }

      const netMerchandiseMicros = grossRevenueMicros - itemsDiscountMicros;
      const shippingChargedMicros = netMerchandiseMicros < 80_000_000n ? 3_000_000n : 0n;
      const taxMicros = 0n;
      const shippingCostMicros = BigInt(rng.int(35, 55)) * 100_000n;
      const rawSubtotalPlusShipping = netMerchandiseMicros + shippingChargedMicros;
      const paymentFeeMicros = (rawSubtotalPlusShipping * 22n) / 1000n;

      // Status roll: ~86% COMPLETED, ~2% PROCESSING, ~8% CANCELLED, ~4% REFUNDED
      // Keep planted story rows predominantly COMPLETED so tracking outage / double-claim assertions hold >= 45
      const statusRoll = rng.next();
      let status: OrderStatus = 'COMPLETED';
      if ((isDoubleClaimSpike || isTrackingBroken) && oi < 48) {
        status = 'COMPLETED';
      } else if (statusRoll < 0.08) {
        status = 'CANCELLED';
      } else if (statusRoll < 0.12) {
        status = 'REFUNDED';
      } else if (statusRoll < 0.14) {
        status = 'PROCESSING';
      }

      const refundedMicros = status === 'REFUNDED' ? rawSubtotalPlusShipping : 0n;
      const revenueMicros =
        status === 'COMPLETED' || status === 'PROCESSING' ? rawSubtotalPlusShipping : 0n;
      const grossProfitMicros =
        status === 'COMPLETED' || status === 'PROCESSING'
          ? revenueMicros - cogsMicros - shippingCostMicros - paymentFeeMicros
          : 0n;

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
            touchedAt: `${date}T04:15:00+06:00`,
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
        status,
        grossRevenueMicros,
        discountMicros: itemsDiscountMicros,
        shippingChargedMicros,
        taxMicros,
        refundedMicros,
        revenueMicros,
        currency: MOCK_ACCOUNTS.CURRENCY,
        cogsMicros,
        isEstimatedCogs: false,
        shippingCostMicros,
        paymentFeeMicros,
        grossProfitMicros,
        isNewCustomer,
        utmSource,
        utmCampaign,
        items,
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
    products: [...DEMO_PRODUCTS],
    customers,
    orders,
    annotations,
  };
}
