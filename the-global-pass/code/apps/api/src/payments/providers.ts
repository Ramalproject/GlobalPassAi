import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env';

/** What a gateway needs to open a hosted payment page. Amounts are in minor units (cents). */
export interface CheckoutRequest {
  paymentId: string;
  caseId: string;
  currency: string;
  lines: { name: string; amount: number }[];
  description: string;
  customer: { name: string; email: string };
  returnUrl: string;
  cancelUrl: string;
}

/** What the gateway says about one payment. Never trusted from the browser: it comes from a signed webhook or a server-to-server lookup. */
export interface ProviderResult { ref: string; paid: boolean; amount: number; currency: string }

export interface PaymentProvider {
  readonly name: 'mock' | 'stripe' | 'razorpay';
  /** Opens a hosted payment page. The card details never reach this application. */
  create(req: CheckoutRequest): Promise<{ ref: string; url: string }>;
  /** Asks the gateway for the current state of a payment. */
  lookup(ref: string, expected: { amount: number; currency: string }): Promise<ProviderResult>;
  /** Verifies the signature of a webhook and returns the payment it reports, or null for an event that is not a completed payment. */
  webhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): ProviderResult | null;
}

const TIMEOUT_MS = 15_000;
const WEBHOOK_TOLERANCE_SECONDS = 300;

const header = (headers: Record<string, string | string[] | undefined>, name: string): string => {
  const v = headers[name];
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
};

/** Constant-time comparison of two hex signatures. */
function sameSignature(expectedHex: string, givenHex: string): boolean {
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(givenHex, 'hex');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

const hmac = (secret: string, message: string | Buffer): string => createHmac('sha256', secret).update(message).digest('hex');

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Payment provider answered ${res.status}`); // the body can hold account details, so it is not logged or returned
  return (await res.json()) as T;
}

/** Development only: no money moves, and a lookup always reports the payment as paid. */
class MockProvider implements PaymentProvider {
  readonly name = 'mock' as const;

  async create(req: CheckoutRequest): Promise<{ ref: string; url: string }> {
    return { ref: `mock_${req.paymentId}`, url: req.returnUrl };
  }

  async lookup(ref: string, expected: { amount: number; currency: string }): Promise<ProviderResult> {
    return { ref, paid: true, amount: expected.amount, currency: expected.currency };
  }

  webhook(): ProviderResult | null {
    throw new BadRequestException('The mock provider has no webhooks.');
  }
}

interface StripeSession { id: string; url: string | null; payment_status: string; amount_total: number | null; currency: string | null }

/** Stripe Checkout, a page hosted by Stripe. Called over REST, so no SDK is needed. */
class StripeProvider implements PaymentProvider {
  readonly name = 'stripe' as const;
  constructor(private readonly secretKey: string, private readonly webhookSecret: string) {}

  private get auth(): Record<string, string> {
    return { Authorization: `Bearer ${this.secretKey}` };
  }

  async create(req: CheckoutRequest): Promise<{ ref: string; url: string }> {
    const body = new URLSearchParams({
      mode: 'payment',
      success_url: req.returnUrl,
      cancel_url: req.cancelUrl,
      client_reference_id: req.paymentId,
      customer_email: req.customer.email,
      'metadata[paymentId]': req.paymentId,
      'metadata[caseId]': req.caseId,
    });
    req.lines.forEach((line, i) => {
      body.set(`line_items[${i}][quantity]`, '1');
      body.set(`line_items[${i}][price_data][currency]`, req.currency.toLowerCase());
      body.set(`line_items[${i}][price_data][unit_amount]`, String(line.amount));
      body.set(`line_items[${i}][price_data][product_data][name]`, line.name);
    });
    const session = await request<StripeSession>('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      // The idempotency key makes a retried request return the same session instead of a second one.
      headers: { ...this.auth, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': req.paymentId },
      body,
    });
    if (!session.url) throw new Error('Stripe returned no checkout address');
    return { ref: session.id, url: session.url };
  }

  private result(s: StripeSession): ProviderResult {
    return { ref: s.id, paid: s.payment_status === 'paid', amount: s.amount_total ?? 0, currency: (s.currency ?? '').toUpperCase() };
  }

  async lookup(ref: string): Promise<ProviderResult> {
    return this.result(await request<StripeSession>(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(ref)}`, { headers: this.auth }));
  }

  webhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): ProviderResult | null {
    // Header format: t=<unix seconds>,v1=<hex>[,v1=<hex>...]. The signed text is "<t>.<exact request body>".
    const parts = header(headers, 'stripe-signature').split(',').map((p) => p.split('=') as [string, string | undefined]);
    const timestamp = parts.find(([k]) => k === 't')?.[1] ?? '';
    const given = parts.filter(([k]) => k === 'v1').map(([, v]) => v ?? '');
    const expected = hmac(this.webhookSecret, `${timestamp}.${raw.toString('utf8')}`);
    if (!/^\d+$/.test(timestamp) || !given.some((g) => sameSignature(expected, g))) throw new BadRequestException('Invalid signature');
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) throw new BadRequestException('Signature too old'); // stops a captured request from being replayed later
    const event = JSON.parse(raw.toString('utf8')) as { type?: string; data?: { object?: StripeSession } };
    if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') return null;
    return event.data?.object?.id ? this.result(event.data.object) : null;
  }
}

interface RazorpayLink { id: string; short_url?: string; status: string; amount: number; amount_paid?: number; currency: string }

/** Razorpay Payment Links, a page hosted by Razorpay. Called over REST, so no SDK is needed. */
class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay' as const;
  constructor(private readonly keyId: string, private readonly keySecret: string, private readonly webhookSecret: string) {}

  private get auth(): Record<string, string> {
    return { Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}` };
  }

  async create(req: CheckoutRequest): Promise<{ ref: string; url: string }> {
    const link = await request<RazorpayLink>('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: { ...this.auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: req.lines.reduce((sum, l) => sum + l.amount, 0),
        currency: req.currency,
        accept_partial: false,
        reference_id: req.paymentId,
        description: req.description.slice(0, 250),
        customer: { name: req.customer.name, email: req.customer.email },
        notify: { sms: false, email: false },
        reminder_enable: false,
        notes: { caseId: req.caseId, paymentId: req.paymentId },
        callback_url: req.returnUrl,
        callback_method: 'get',
      }),
    });
    if (!link.short_url) throw new Error('Razorpay returned no payment address');
    return { ref: link.id, url: link.short_url };
  }

  private result(l: RazorpayLink): ProviderResult {
    return { ref: l.id, paid: l.status === 'paid', amount: l.amount_paid ?? 0, currency: l.currency };
  }

  async lookup(ref: string): Promise<ProviderResult> {
    return this.result(await request<RazorpayLink>(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(ref)}`, { headers: this.auth }));
  }

  webhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): ProviderResult | null {
    // The signature is the HMAC-SHA256 of the exact request body, keyed with the webhook secret.
    if (!sameSignature(hmac(this.webhookSecret, raw), header(headers, 'x-razorpay-signature'))) throw new BadRequestException('Invalid signature');
    const event = JSON.parse(raw.toString('utf8')) as { event?: string; payload?: { payment_link?: { entity?: RazorpayLink } } };
    const link = event.payload?.payment_link?.entity;
    return event.event === 'payment_link.paid' && link?.id ? this.result(link) : null;
  }
}

export function createProvider(cfg: Env): PaymentProvider {
  // env() has already checked that the keys of the chosen provider are present.
  if (cfg.PAYMENT_PROVIDER === 'stripe') return new StripeProvider(cfg.STRIPE_SECRET_KEY!, cfg.STRIPE_WEBHOOK_SECRET!);
  if (cfg.PAYMENT_PROVIDER === 'razorpay') return new RazorpayProvider(cfg.RAZORPAY_KEY_ID!, cfg.RAZORPAY_KEY_SECRET!, cfg.RAZORPAY_WEBHOOK_SECRET!);
  return new MockProvider();
}
