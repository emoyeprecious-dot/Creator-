import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const FLW_SECRET_KEY = Deno.env.get("FLW_SECRET_KEY") || "";
const FLW_PUBLIC_KEY = Deno.env.get("FLW_PUBLIC_KEY") || "";
const FLW_WEBHOOK_HASH = Deno.env.get("FLW_WEBHOOK_HASH") || "";
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, verif-hash",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}
function money(n: unknown) {
  const v = Number(n);
  if (!Number.isFinite(v)) throw new Error("Invalid monetary amount.");
  return Math.round((v + Number.EPSILON) * 100) / 100;
}
function addPeriod(date: Date, interval: string) {
  const d = new Date(date);
  if (interval === "yearly") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}
const FLW_CURRENCIES = new Set(["USD","GBP","EUR","NGN","GHS","KES","ZAR","UGX","RWF","TZS","EGP","ETB","XAF","XOF","MWK","SLL","ZMW"]);
const FLW_PAYOUT_ROUTES: Record<string, { currency: string; bank: boolean; mobile: { code: string; name: string }[] }> = {
  NG:{currency:"NGN",bank:true,mobile:[]}, US:{currency:"USD",bank:true,mobile:[]}, GB:{currency:"GBP",bank:true,mobile:[]},
  GH:{currency:"GHS",bank:true,mobile:[{code:"MTN",name:"MTN Mobile Money"},{code:"AIRTELTIGO",name:"AirtelTigo Money"},{code:"VODAFONE",name:"Telecel Money"}]},
  KE:{currency:"KES",bank:true,mobile:[{code:"MPS",name:"M-Pesa"}]},
  MW:{currency:"MWK",bank:true,mobile:[]}, SL:{currency:"SLL",bank:true,mobile:[]},
  TZ:{currency:"TZS",bank:true,mobile:[{code:"AIRTEL",name:"Airtel Money"},{code:"HALOPESA",name:"HaloPesa"},{code:"TIGO",name:"Mixx by Yas"},{code:"VODACOM",name:"M-Pesa"}]},
  UG:{currency:"UGX",bank:true,mobile:[{code:"AIRTEL",name:"Airtel Money"},{code:"MTN",name:"MTN Mobile Money"}]},
  ZA:{currency:"ZAR",bank:true,mobile:[]}, CM:{currency:"XAF",bank:true,mobile:[{code:"MTN",name:"MTN Mobile Money"},{code:"ORANGEMONEY",name:"Orange Money"}]},
  CI:{currency:"XOF",bank:true,mobile:[{code:"MOOV",name:"Moov Money"},{code:"MTN",name:"MTN Mobile Money"},{code:"ORANGE",name:"Orange Money"},{code:"WAVE",name:"Wave"}]},
  SN:{currency:"XOF",bank:true,mobile:[{code:"ORANGEMONEY",name:"Orange Money"},{code:"WAVE",name:"Wave"}]},
  RW:{currency:"RWF",bank:true,mobile:[{code:"MPS",name:"M-Pesa"},{code:"MTN",name:"MTN Mobile Money"}]},
  ZM:{currency:"ZMW",bank:true,mobile:[{code:"MPS",name:"M-Pesa"}]},
  EG:{currency:"EGP",bank:true,mobile:[]}, ET:{currency:"ETB",bank:true,mobile:[]},
  AD:{currency:"EUR",bank:true,mobile:[]}, AT:{currency:"EUR",bank:true,mobile:[]}, BE:{currency:"EUR",bank:true,mobile:[]},
  BG:{currency:"EUR",bank:true,mobile:[]}, CH:{currency:"EUR",bank:true,mobile:[]}, CY:{currency:"EUR",bank:true,mobile:[]},
  CZ:{currency:"EUR",bank:true,mobile:[]}, DE:{currency:"EUR",bank:true,mobile:[]}, DK:{currency:"EUR",bank:true,mobile:[]},
  EE:{currency:"EUR",bank:true,mobile:[]}, ES:{currency:"EUR",bank:true,mobile:[]}, FI:{currency:"EUR",bank:true,mobile:[]},
  FR:{currency:"EUR",bank:true,mobile:[]}, GR:{currency:"EUR",bank:true,mobile:[]}, HR:{currency:"EUR",bank:true,mobile:[]},
  HU:{currency:"EUR",bank:true,mobile:[]}, IE:{currency:"EUR",bank:true,mobile:[]}, IS:{currency:"EUR",bank:true,mobile:[]},
  IT:{currency:"EUR",bank:true,mobile:[]}, LI:{currency:"EUR",bank:true,mobile:[]}, LT:{currency:"EUR",bank:true,mobile:[]},
  LU:{currency:"EUR",bank:true,mobile:[]}, LV:{currency:"EUR",bank:true,mobile:[]}, MC:{currency:"EUR",bank:true,mobile:[]},
  MT:{currency:"EUR",bank:true,mobile:[]}, NL:{currency:"EUR",bank:true,mobile:[]}, NO:{currency:"EUR",bank:true,mobile:[]},
  PL:{currency:"EUR",bank:true,mobile:[]}, PT:{currency:"EUR",bank:true,mobile:[]}, RO:{currency:"EUR",bank:true,mobile:[]},
  SE:{currency:"EUR",bank:true,mobile:[]}, SI:{currency:"EUR",bank:true,mobile:[]}, SK:{currency:"EUR",bank:true,mobile:[]},
  SM:{currency:"EUR",bank:true,mobile:[]}, VA:{currency:"EUR",bank:true,mobile:[]}
};
const FLW_SENDER_MOBILE_NUMBER = Deno.env.get("FLW_SENDER_MOBILE_NUMBER") || "";
function payoutCountryList() {
  return Object.entries(FLW_PAYOUT_ROUTES).map(([country, route]) => ({
    country, currency:route.currency, methods:[...(route.bank?["bank"]:[]),...(route.mobile.length?["mobile_money"]:[])]
  }));
}
async function flutterwaveBanks(country:string) {
  if (!FLW_SECRET_KEY) throw new Error("Flutterwave secret key is not configured.");
  const url = "https://api.flutterwave.com/v3/banks/" + encodeURIComponent(country) + "?include_provider_type=1";
  const response = await fetch(url,{headers:{Authorization:"Bearer "+FLW_SECRET_KEY,Accept:"application/json"}});
  const result = await response.json().catch(()=>({}));
  if (!response.ok || result.status!=="success" || !Array.isArray(result.data)) {
    throw new Error(String(result.message || "Flutterwave could not load banks for this country."));
  }
  return result.data as Record<string,any>[];
}
async function flutterwaveBranches(bankId:string|number) {
  if(!FLW_SECRET_KEY) throw new Error("Flutterwave secret key is not configured.");
  const response=await fetch("https://api.flutterwave.com/v3/banks/"+encodeURIComponent(String(bankId))+"/branches",{headers:{Authorization:"Bearer "+FLW_SECRET_KEY,Accept:"application/json"}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.status!=="success"||!Array.isArray(result.data)) throw new Error(String(result.message||"Flutterwave could not load bank branches."));
  return result.data as Record<string,any>[];
}
async function getPayoutOptions(user:any, body:Record<string,any>) {
  const {data:profile,error}=await db.from("profiles").select("account_type").eq("id",user.id).maybeSingle();
  if(error) throw error;
  if(profile?.account_type!=="creator") throw new Error("Only creator accounts can manage payout details.");
  const country=String(body.country||"").toUpperCase();
  if(!/^[A-Z]{2}$/.test(country)) throw new Error("Choose a valid payout country.");
  const route=FLW_PAYOUT_ROUTES[country];
  if(!route) return {ok:true,directSupported:false,supportedCountries:payoutCountryList()};
  let banks:Record<string,any>[]=[];
  let bankDirectoryAvailable=true;
  if(route.bank) {
    try { banks=await flutterwaveBanks(country); }
    catch(error) { bankDirectoryAvailable=false; console.warn("[Dense payouts] Bank lookup unavailable for",country,error); }
  }
  // Flutterwave's provider-inclusive directory may contain traditional banks,
  // digital/fintech banks and other payout institutions. Keep every selectable
  // institution with a usable code; filtering to provider_type "bank" hides
  // fintech options that creators may actually use.
  const bankOptions=banks.map(b=>{
    const type=String(b.provider_type||b.type||"").trim();
    const name=String(b.name||"").trim();
    return {id:String(b.id||""),code:String(b.code||""),name,providerType:type,hasBranches:!!b.has_branches};
  }).filter(b=>b.code&&b.name);
  if(route.bank && !bankOptions.length) bankDirectoryAvailable=false;
  const methods:string[]=[];
  if(route.bank) methods.push("bank");
  if(route.mobile.length) methods.push("mobile_money");
  return {ok:true,directSupported:true,country,currency:route.currency,methods,banks:bankOptions,mobileNetworks:route.mobile,bankDirectoryAvailable,
    requirements:{swiftCode:country==="US"||route.currency==="EUR",routingNumber:country==="US"}};

}

const flutterwaveRateCache = new Map<string, { rate: number; fetchedAt: string; expiresAt: number }>();
const FLW_RATE_CACHE_MS = 3 * 60 * 60 * 1000;

async function getFlutterwaveRate(from: string, to: string) {
  const source = String(from || "USD").toUpperCase();
  const target = String(to || "USD").toUpperCase();
  if (!/^[A-Z]{3}$/.test(source) || !/^[A-Z]{3}$/.test(target)) throw new Error("Invalid currency pair.");
  if (source === target) return { rate: 1, fromCurrency: source, toCurrency: target, fetchedAt: new Date().toISOString(), provider: "flutterwave" };
  if (!FLW_SECRET_KEY) throw new Error("Flutterwave secret key is not configured on the payment backend.");
  const key = source + ":" + target;
  const now = Date.now();
  const memory = flutterwaveRateCache.get(key);
  if (memory && memory.expiresAt > now) return { rate: memory.rate, fromCurrency: source, toCurrency: target, fetchedAt: memory.fetchedAt, provider: "flutterwave" };

  let storedCache: Record<string, any> = {};
  try {
    const { data } = await db.from("platform_settings").select("value").eq("key", "flutterwave_fx_cache").maybeSingle();
    storedCache = data?.value?.rates && typeof data.value.rates === "object" ? data.value.rates : {};
    const saved = storedCache[key];
    if (saved && Number(saved.rate) > 0 && Date.parse(saved.fetchedAt || "") + FLW_RATE_CACHE_MS > now) {
      const cached = { rate: Number(saved.rate), fetchedAt: String(saved.fetchedAt), expiresAt: Date.parse(saved.fetchedAt) + FLW_RATE_CACHE_MS };
      flutterwaveRateCache.set(key, cached);
      return { rate: cached.rate, fromCurrency: source, toCurrency: target, fetchedAt: cached.fetchedAt, provider: "flutterwave" };
    }
  } catch (error) {
    console.warn("[Artistic FX] Could not read cached Flutterwave rate", error);
  }

  // Flutterwave's transfer-rates endpoint takes the amount in the destination currency.
  // Asking for 1 destination unit lets us derive destination units per 1 source unit.
  const endpoint = new URL("https://api.flutterwave.com/v3/transfers/rates");
  endpoint.searchParams.set("amount", "1");
  endpoint.searchParams.set("destination_currency", target);
  endpoint.searchParams.set("source_currency", source);
  const response = await fetch(endpoint.toString(), {
    method: "GET",
    headers: { Authorization: "Bearer " + FLW_SECRET_KEY, Accept: "application/json" },
  });
  const result = await response.json().catch(() => ({}));
  const sourceAmount = Number(result?.data?.source?.amount);
  const destinationAmount = Number(result?.data?.destination?.amount);
  if (!response.ok || result?.status !== "success" || !Number.isFinite(sourceAmount) || sourceAmount <= 0 || !Number.isFinite(destinationAmount) || destinationAmount <= 0) {
    const detail = result?.message || result?.error || "Flutterwave did not return a usable rate for " + source + " to " + target + ".";
    throw new Error(String(detail));
  }
  const rate = destinationAmount / sourceAmount;
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Flutterwave returned an invalid exchange rate for " + source + " to " + target + ".");
  const fetchedAt = new Date().toISOString();
  flutterwaveRateCache.set(key, { rate, fetchedAt, expiresAt: now + FLW_RATE_CACHE_MS });
  storedCache[key] = { rate, fetchedAt };
  try {
    const { error } = await db.from("platform_settings").upsert({ key: "flutterwave_fx_cache", value: { rates: storedCache, updatedAt: fetchedAt } }, { onConflict: "key" });
    if (error) console.warn("[Artistic FX] Could not persist Flutterwave rate cache", error);
  } catch (error) {
    console.warn("[Artistic FX] Could not persist Flutterwave rate cache", error);
  }
  return { rate, fromCurrency: source, toCurrency: target, fetchedAt, provider: "flutterwave" };
}

async function convertCurrency(amount: number, from: string, to: string) {
  const source = String(from || "USD").toUpperCase();
  const target = String(to || "USD").toUpperCase();
  if (source === target) return money(amount);
  const quote = await getFlutterwaveRate(source, target);
  return money(Number(amount) * quote.rate);
}

async function getUser(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Sign in is required.");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new Error("Your session is invalid or expired.");
  return data.user;
}
async function isAdmin(userId: string) {
  const { data, error } = await db.from("admin_roles").select("role").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return !!data;
}
async function getPolicy() {
  const { data, error } = await db.from("platform_settings").select("value").eq("key", "admin_policy").maybeSingle();
  if (error) throw error;
  return {
    oneTime: 10,
    subscription: 10,
    commissionMode: "regional",
    oneTimeAfrica: 10,
    subscriptionAfrica: 10,
    oneTimeInternational: 10,
    subscriptionInternational: 10,
    dailyFee: 0,
    dailyFeeAfrica: 0,
    dailyFeeInternational: 0,
    dailyFeeAfricaCurrency: "NGN",
    dailyFeeInternationalCurrency: "USD",
    dailyFeeCurrency: "NGN",
    dailyFeeScope: "regional",
    minimumPayout: 0,
    payoutsEnabled: true,
    oneTimeFlatFee: 0,
    subscriptionFlatFee: 0,
    oneTimeFlatFeeAfrica: null,
    oneTimeFlatFeeInternational: null,
    subscriptionFlatFeeAfrica: null,
    subscriptionFlatFeeInternational: null,
    flatFeePayer: "creator",
    ...(data?.value || {}),
  };
}
async function verifyFlutterwave(transactionId: string, payment: Record<string, any>) {
  if (!FLW_SECRET_KEY) throw new Error("Flutterwave secret key is not configured on the payment backend.");
  const response = await fetch("https://api.flutterwave.com/v3/transactions/" + encodeURIComponent(transactionId) + "/verify", {
    headers: { Authorization: "Bearer " + FLW_SECRET_KEY, Accept: "application/json" },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.status !== "success" || !result.data) {
    throw new Error("Flutterwave could not verify this transaction.");
  }
  const d = result.data;
  if (d.status !== "successful") throw new Error("Flutterwave has not marked this transaction successful.");
  if (String(d.tx_ref) !== String(payment.provider_reference)) throw new Error("Payment reference does not match.");
  if (String(d.currency).toUpperCase() !== String(payment.currency).toUpperCase()) throw new Error("Payment currency does not match.");
  if (money(d.amount) !== money(payment.charged_amount ?? payment.amount)) throw new Error("Verified payment amount does not match the expected checkout total.");
  return result;
}
async function settlePayment(payment: Record<string, any>, verification: Record<string, any>) {
  const now = new Date();
  const { data: existing, error: existingError } = await db.from("payments").select("id,status").eq("id", payment.id).single();
  if (existingError) throw existingError;
  if (existing.status === "successful") return { ok: true, alreadyProcessed: true };

  const d = verification.data;
  if (payment.payment_type === "one_time") {
    const { error: purchaseError } = await db.from("purchases").update({
      status: "paid",
      amount: payment.base_amount, currency: payment.currency,
      provider_reference: payment.provider_reference,
      purchased_at: now.toISOString(),
    }).eq("id", payment.purchase_id);
    if (purchaseError) throw purchaseError;

    const { data: creation, error: creationError } = await db.from("creations")
      .select("id,creator_id,title,access_type")
      .eq("id", payment.target_id).single();
    if (creationError) throw creationError;

    const { error: entitlementError } = await db.from("content_entitlements").upsert({
      user_id: payment.user_id,
      creator_id: payment.creator_id,
      creation_id: payment.target_id,
      purchase_id: payment.purchase_id,
      entitlement_type: "one_time",
      starts_at: now.toISOString(),
      status: "active",
      license_snapshot: {
        license: "personal_use",
        creation_title: creation.title,
        creator_id: creation.creator_id,
        terms_version: "artistic-personal-use-v1",
        captured_at: now.toISOString(),
      },
    }, { onConflict: "purchase_id" });
    if (entitlementError) throw entitlementError;
  } else if (payment.payment_type === "subscription") {
    const { data: sub, error: subReadError } = await db.from("subscriptions")
      .select("id,billing_interval").eq("id", payment.subscription_id).single();
    if (subReadError) throw subReadError;
    const interval = sub.billing_interval || "monthly";
    const ends = addPeriod(now, interval);
    const { error: subError } = await db.from("subscriptions").update({
      status: "active",
      starts_at: now.toISOString(),
      renews_at: ends.toISOString(),
      ends_at: ends.toISOString(),
      amount: payment.base_amount,
      currency: payment.currency,
      provider_reference: payment.provider_reference,
    }).eq("id", payment.subscription_id);
    if (subError) throw subError;
    const { error: entitlementError } = await db.from("content_entitlements").upsert({
      user_id: payment.user_id,
      creator_id: payment.creator_id,
      subscription_id: payment.subscription_id,
      entitlement_type: "subscription",
      starts_at: now.toISOString(),
      expires_at: ends.toISOString(),
      status: "active",
      license_snapshot: {
        license: "personal_use",
        terms_version: "artistic-personal-use-v1",
        captured_at: now.toISOString(),
      },
    }, { onConflict: "subscription_id" });
    if (entitlementError) throw entitlementError;
  }

  const pricingCurrency = String(payment.metadata?.pricing_currency || payment.currency || "NGN").toUpperCase();
  const pricingAmount = money(payment.metadata?.pricing_amount ?? payment.base_amount);
  const commissionInPricingCurrency = money(pricingAmount * Number(payment.commission_percent || 0) / 100);
  const flatFeeBase = money(payment.fee_snapshot?.flat_fee_amount_base ?? payment.fee_snapshot?.flat_fee_amount_ngn ?? 0);
  const flatFeeBaseCurrency = String(payment.fee_snapshot?.flat_fee_base_currency || "NGN").toUpperCase();
  const flatFeeInPricingCurrency = flatFeeBase > 0 ? await convertCurrency(flatFeeBase, flatFeeBaseCurrency, pricingCurrency) : 0;
  const creatorPaidFlatFee = payment.fee_snapshot?.flat_fee_payer === "creator" ? flatFeeInPricingCurrency : 0;
  const creatorSettlement = money(pricingAmount - commissionInPricingCurrency - creatorPaidFlatFee);
  const { error: earningError } = await db.from("earnings").upsert({
    creator_id: payment.creator_id,
    payment_id: payment.id,
    gross_amount: pricingAmount,
    platform_fee: commissionInPricingCurrency + creatorPaidFlatFee,
    creator_amount: creatorSettlement,
    currency: pricingCurrency,
    status: "pending",
    commission_percent: payment.commission_percent,
    flat_fee_amount: creatorPaidFlatFee,
    fee_snapshot: { ...(payment.fee_snapshot || {}), settlement_currency: pricingCurrency, settlement_gross: pricingAmount, settlement_creator_net: creatorSettlement },
    available_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  }, { onConflict: "payment_id" });
  if (earningError) throw earningError;

  // Mark the payment successful last. If any entitlement or ledger write fails,
  // a retry can safely finish settlement instead of leaving a paid-but-locked order.
  const { error: updateError } = await db.from("payments").update({
    status: "successful",
    transaction_id: String(d.id),
    verified_at: now.toISOString(),
    raw_verification: verification,
    updated_at: now.toISOString(),
  }).eq("id", payment.id).eq("status", "pending");
  if (updateError) throw updateError;
  return { ok: true, alreadyProcessed: false };
}
async function createCheckout(user: any, body: Record<string, any>) {
  if (!FLW_PUBLIC_KEY) throw new Error("Flutterwave public key is not configured on the payment backend.");
  const type = String(body.type || "");
  const targetId = String(body.targetId || "");
  if (!["one_time", "subscription"].includes(type) || !/^[0-9a-f-]{36}$/i.test(targetId)) {
    throw new Error("Choose a valid creation or subscription plan.");
  }
  let creatorId = "";
  let baseAmount = 0;
  let currency = "NGN";
  let purchaseId: string | null = null;
  let subscriptionId: string | null = null;
  let interval = "";
  let title = "";

  const { data: buyerProfile, error: buyerProfileError } = await db.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
  if (buyerProfileError) throw buyerProfileError;
  if (buyerProfile?.account_type !== "viewer") throw new Error("Only viewer accounts can purchase creator content.");

  if (type === "one_time") {
    const { data, error } = await db.from("creations")
      .select("id,creator_id,title,price,currency,access_type,is_published,admin_hidden")
      .eq("id", targetId).single();
    if (error || !data) throw new Error("This creation is not available for purchase.");
    if (data.access_type !== "one_time" || !data.is_published || data.admin_hidden) throw new Error("This creation is not currently for sale.");
    creatorId = data.creator_id; baseAmount = money(data.price); currency = String(data.currency || "NGN").toUpperCase(); title = data.title || "Creation";
    if (creatorId === user.id) throw new Error("You cannot purchase your own creation.");
    if (baseAmount <= 0) throw new Error("This creation has no valid purchase price.");
    const { data: existingPurchase, error: existingPurchaseError } = await db.from("purchases")
      .select("id,status").eq("creation_id", targetId).eq("buyer_id", user.id).maybeSingle();
    if (existingPurchaseError) throw existingPurchaseError;
    if (existingPurchase?.status === "paid") throw new Error("You already own this creation.");
    if (existingPurchase?.id) {
      const { error: staleError } = await db.from("payments").update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("purchase_id", existingPurchase.id).eq("status", "pending");
      if (staleError) throw staleError;
    }
    const { data: purchase, error: purchaseError } = await db.from("purchases").upsert({
      creation_id: targetId, creator_id: creatorId, buyer_id: user.id, status: "pending",
      amount: baseAmount, currency, provider: "flutterwave",
    }, { onConflict: "creation_id,buyer_id" }).select("id").single();
    if (purchaseError) throw purchaseError;
    purchaseId = purchase.id;
  } else {
    const { data, error } = await db.from("creator_plans")
      .select("id,creator_id,name,price,currency,billing_interval,is_active")
      .eq("id", targetId).single();
    if (error || !data || !data.is_active) throw new Error("This subscription plan is not available.");
    creatorId = data.creator_id; baseAmount = money(data.price); currency = String(data.currency || "NGN").toUpperCase(); title = data.name; interval = data.billing_interval;
    if (creatorId === user.id) throw new Error("You cannot subscribe to your own creator plan.");
    if (baseAmount <= 0 || !["monthly", "yearly"].includes(interval)) throw new Error("This subscription plan is not configured correctly.");
    const { data: activeSubscription, error: activeSubscriptionError } = await db.from("subscriptions")
      .select("id").eq("creator_id", creatorId).eq("subscriber_id", user.id).eq("status", "active").gt("ends_at", new Date().toISOString()).limit(1);
    if (activeSubscriptionError) throw activeSubscriptionError;
    if (activeSubscription?.length) throw new Error("You already have an active subscription to this creator. Renew after it expires.");
    const { data: sub, error: subError } = await db.from("subscriptions").insert({
      creator_id: creatorId, subscriber_id: user.id, plan_id: targetId, status: "pending",
      provider: "flutterwave", billing_interval: interval, amount: baseAmount, currency,
    }).select("id").single();
    if (subError) throw subError;
    subscriptionId = sub.id;
  }

  const pricingCurrency = currency;
  const pricingAmount = baseAmount;
  const requestedCurrency = String(body.currency || pricingCurrency).toUpperCase();
  currency = FLW_CURRENCIES.has(requestedCurrency) ? requestedCurrency : "USD";
  baseAmount = await convertCurrency(baseAmount, pricingCurrency, currency);

  const policy = await getPolicy();
  const { data: creatorProfile, error: creatorProfileError } = await db.from("creator_profiles").select("country_code").eq("user_id", creatorId).maybeSingle();
  if (creatorProfileError) throw creatorProfileError;
  const creatorCountryCode = String(creatorProfile?.country_code || "").toUpperCase();
  const africanCountries = new Set("DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" "));
  const commissionRegion = africanCountries.has(creatorCountryCode) ? "africa" : "international";
  const regionalCommission = commissionRegion === "africa"
    ? (type === "one_time" ? policy.oneTimeAfrica : policy.subscriptionAfrica)
    : (type === "one_time" ? policy.oneTimeInternational : policy.subscriptionInternational);
  const commissionPercent = Math.max(0, Math.min(100, Number(policy.commissionMode === "global"
    ? (type === "one_time" ? policy.oneTime : policy.subscription)
    : (regionalCommission ?? (type === "one_time" ? policy.oneTime : policy.subscription))) || 0));
  // DENSE platform flat fees use regional base currencies: NGN in Africa, USD internationally.
  // Creator prices remain in the creator's own configured currency and are converted only for the buyer.
  const flatFeeBaseCurrency = commissionRegion === "africa" ? "NGN" : "USD";
  const regionalFlatFee = commissionRegion === "africa"
    ? (type === "one_time" ? policy.oneTimeFlatFeeAfrica : policy.subscriptionFlatFeeAfrica)
    : (type === "one_time" ? policy.oneTimeFlatFeeInternational : policy.subscriptionFlatFeeInternational);
  const legacyFlatFee = type === "one_time" ? policy.oneTimeFlatFee : policy.subscriptionFlatFee;
  const flatFeeBase = money(regionalFlatFee ?? legacyFlatFee ?? 0);
  const flatFee = flatFeeBase > 0 ? await convertCurrency(flatFeeBase, flatFeeBaseCurrency, currency) : 0;
  const payer = policy.flatFeePayer === "buyer" ? "buyer" : "creator";
  const commission = money(baseAmount * commissionPercent / 100);
  const creatorNet = money(baseAmount - commission - (payer === "creator" ? flatFee : 0));
  if (creatorNet < 0) throw new Error("The configured commission and creator-paid flat fee exceed the item price. Adjust platform fees.");
  const chargedAmount = money(baseAmount + (payer === "buyer" ? flatFee : 0));
  const txRef = "ART" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
  const feeSnapshot = {
    commission_percent: commissionPercent,
    commission_amount: commission,
    flat_fee_amount: flatFee,
    flat_fee_amount_base: flatFeeBase,
    flat_fee_base_currency: flatFeeBaseCurrency,
    flat_fee_payer: payer,
    daily_fee_amount: 0,
    currency,
    creator_country_code: creatorCountryCode || null,
    commission_region: commissionRegion,
    commission_mode: policy.commissionMode || "global",
    policy_version: "artistic-fees-v2",
    captured_at: new Date().toISOString(),
  };
  const { data: payment, error: paymentError } = await db.from("payments").insert({
    user_id: user.id, creator_id: creatorId, purchase_id: purchaseId, subscription_id: subscriptionId,
    provider: "flutterwave", provider_reference: txRef, amount: chargedAmount, currency,
    status: "pending", payment_type: type, target_id: targetId, base_amount: baseAmount,
    charged_amount: chargedAmount, commission_percent: commissionPercent,
    commission_amount: commission, flat_fee_amount: flatFee, daily_fee_amount: 0,
    creator_net_amount: creatorNet, fee_snapshot: feeSnapshot,
    metadata: { title, interval: interval || null, flat_fee_payer: payer, pricing_currency: pricingCurrency, pricing_amount: pricingAmount, viewer_currency: currency },
  }).select("id").single();
  if (paymentError) throw paymentError;

  return {
    ok: true,
    paymentId: payment.id,
    txRef,
    publicKey: FLW_PUBLIC_KEY,
    amount: chargedAmount,
    currency,
    title,
    customer: { email: user.email, name: user.user_metadata?.full_name || user.user_metadata?.display_name || "" },
    customizations: { title: "Artistic", description: title, logo: "" },
  };
}

async function quoteAdFee(user: any, body: Record<string, any>) {
  const days = Math.max(1, Math.min(365, Math.floor(Number(body.days || 1))));
  const { data: profile, error: profileError } = await db.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.account_type !== "creator") throw new Error("Only creator accounts can request an ad fee quote.");
  const { data: creator, error: creatorError } = await db.from("creator_profiles").select("country_code").eq("user_id", user.id).maybeSingle();
  if (creatorError) throw creatorError;
  const code = String(creator?.country_code || "").toUpperCase();
  const african = new Set("DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" "));
  const region = african.has(code) ? "africa" : "international";
  const policy = await getPolicy();
  const hasRegionalFees = policy.dailyFeeAfrica !== null && policy.dailyFeeAfrica !== undefined || policy.dailyFeeInternational !== null && policy.dailyFeeInternational !== undefined;
  const legacyScope = policyScope(policy);
  const regionFee = region === "africa" ? policy.dailyFeeAfrica : policy.dailyFeeInternational;
  const applies = hasRegionalFees
    ? regionFee !== null && regionFee !== undefined && Number(regionFee) > 0
    : legacyScope === "all" || legacyScope === region;
  const scope = hasRegionalFees ? "regional" : legacyScope;
  const currencyByCountry: Record<string, string> = { DZ:"DZD",AO:"AOA",BJ:"XOF",BW:"BWP",BF:"XOF",BI:"BIF",CV:"CVE",CM:"XAF",CF:"XAF",TD:"XAF",KM:"KMF",CD:"CDF",CG:"XAF",CI:"XOF",DJ:"DJF",EG:"EGP",GQ:"XAF",ER:"ERN",SZ:"SZL",ET:"ETB",GA:"XAF",GM:"GMD",GH:"GHS",GN:"GNF",GW:"XOF",KE:"KES",LS:"LSL",LR:"LRD",LY:"LYD",MG:"MGA",MW:"MWK",ML:"XOF",MR:"MRU",MU:"MUR",MA:"MAD",MZ:"MZN",NA:"NAD",NE:"XOF",NG:"NGN",RW:"RWF",ST:"STN",SN:"XOF",SC:"SCR",SL:"SLE",SO:"SOS",ZA:"ZAR",SS:"SSP",SD:"SDG",TZ:"TZS",TG:"XOF",TN:"TND",UG:"UGX",ZM:"ZMW",ZW:"USD",US:"USD",GB:"GBP",CA:"CAD",AU:"AUD",NZ:"NZD",IN:"INR",CN:"CNY",JP:"JPY",KR:"KRW",AE:"AED",SA:"SAR",BR:"BRL",MX:"MXN",SG:"SGD",CH:"CHF",TR:"TRY",RU:"RUB",HK:"HKD",ID:"IDR",MY:"MYR",TH:"THB",PH:"PHP",PK:"PKR",BD:"BDT",IL:"ILS",NO:"NOK",SE:"SEK",DK:"DKK",PL:"PLN",CZ:"CZK",HU:"HUF",RO:"RON",BG:"BGN",IS:"ISK" };
  const targetCurrency = currencyByCountry[code] || "USD";
  // Regional DENSE advertising fees have independent base currencies.
  // Africa is always configured in NGN; international is always configured in USD.
  const baseCurrency = region === "africa" ? "NGN" : "USD";
  const unitBase = money(hasRegionalFees
    ? (region === "africa" ? policy.dailyFeeAfrica : policy.dailyFeeInternational) || 0
    : policy.dailyFee || 0);
  const totalBase = money(unitBase * days);
  const total = applies && totalBase > 0 ? await convertCurrency(totalBase, baseCurrency, targetCurrency) : 0;
  return { ok:true, applies, scope, region, countryCode:code || null, days, baseAmount:totalBase, baseCurrency, amount:total, currency:targetCurrency };
}
function policyScope(policy: Record<string, any>) {
  const value = String(policy.dailyFeeScope || "all");
  return ["africa", "international", "all"].includes(value) ? value : "all";
}

async function resolveFlutterwaveAccount(country:string,accountNumber:string,bankCode:string,method="bank") {
  if(!FLW_SECRET_KEY) throw new Error("Flutterwave secret key is not configured.");
  if(!["NG","GH"].includes(country)) throw new Error("Flutterwave account-name verification is not available for this payout country through the current API.");
  const response=await fetch("https://api.flutterwave.com/v3/accounts/resolve",{
    method:"POST",headers:{Authorization:"Bearer "+FLW_SECRET_KEY,"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify({account_number:accountNumber,account_bank:bankCode,country})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.status!=="success"||!result.data?.account_name) throw new Error(String(result.message||"Flutterwave could not verify this account. Check the account number and bank."));
  const banks=method==="bank"?await flutterwaveBanks(country):[];
  const match=banks.find(b=>String(b.code)===bankCode);
  const network=FLW_PAYOUT_ROUTES[country]?.mobile.find(x=>x.code===bankCode);
  return {verified:true,accountName:String(result.data.account_name),bankName:String(match?.name||network?.name||""),bankCode};
}
async function savePayoutAccount(user: any, body: Record<string, any>) {
  const { data: profile, error: profileError } = await db.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.account_type !== "creator") throw new Error("Only creator accounts can save payout details.");
  const residenceCountry=String(body.residenceCountry||"").toUpperCase();
  const payoutCountry=String(body.payoutCountry||"").toUpperCase();
  const route=FLW_PAYOUT_ROUTES[payoutCountry];
  const method=String(body.method||"");
  const accountName=String(body.accountName||"").trim();
  let accountNumber=String(body.accountNumber||"").trim().replace(/\\s+/g,"");
  const currency=String(body.currency||"").toUpperCase();
  if(!/^[A-Z]{2}$/.test(residenceCountry)||!route||currency!==route.currency) throw new Error("Choose a valid payout country and currency.");
  if(FLW_PAYOUT_ROUTES[residenceCountry] && payoutCountry!==residenceCountry) throw new Error("Choose your residence country as the payout country.");
  if(!FLW_PAYOUT_ROUTES[residenceCountry] && payoutCountry===residenceCountry) throw new Error("Choose one of the supported payout countries.");
  if(body.agreementAccepted!==true) throw new Error("Accept the payout terms to continue.");
  let bank="",bankCode="",branchCode="",mobileNetwork="";
  let beneficiary:any={};
  if(method==="bank") {
    if(!route.bank) throw new Error("Bank payouts are not available for this country.");
    bank=String(body.bank||"").trim(); bankCode=String(body.bankCode||"").trim(); branchCode=String(body.branchCode||"").trim();
    if(!bankCode || !accountNumber || !/^[A-Za-z0-9-]{4,34}$/.test(accountNumber)) throw new Error("Enter valid bank account details.");
    const resolved=await resolveFlutterwaveAccount(payoutCountry,accountNumber,bankCode);
    if(!resolved.verified||!resolved.accountName) throw new Error("Flutterwave could not verify this bank account. Check the account number and bank.");
    accountName=resolved.accountName;
    const banks=await flutterwaveBanks(payoutCountry);
    const match=banks.find(b=>String(b.code)===bankCode);
    if(!match) throw new Error("Select a bank supported for this payout country.");
    const type=String(match.provider_type||match.type||"").toLowerCase();
    if(type && !type.includes("bank")) throw new Error("Select a bank account, not a mobile-money provider.");
    bank=String(match.name||bank);
    if(!!match.has_branches) {
      if(!branchCode) throw new Error("Select the bank branch.");
      const branches=await flutterwaveBranches(match.id);
      if(!branches.some(b=>String(b.branch_code||"")===branchCode)) throw new Error("Select a branch listed by Flutterwave.");
    }
    const swiftCode=String(body.swiftCode||"").trim().toUpperCase();
    const routingNumber=String(body.routingNumber||"").trim();
    if((payoutCountry==="US"||route.currency==="EUR")&&!/^[A-Z0-9]{8,11}$/.test(swiftCode)) throw new Error("Enter a valid SWIFT/BIC code.");
    if(payoutCountry==="US"&&!/^\\d{9}$/.test(routingNumber)) throw new Error("Enter a valid 9-digit US routing number.");
    beneficiary={swiftCode,routingNumber};
    if(payoutCountry==="ZA") {
      beneficiary={...beneficiary,firstName:String(body.firstName||"").trim(),lastName:String(body.lastName||"").trim(),email:String(body.email||"").trim(),mobileNumber:String(body.mobileNumber||"").trim(),recipientAddress:String(body.recipientAddress||"").trim()};
      if(!beneficiary.firstName||!beneficiary.lastName||!/^\\S+@\\S+\\.\\S+$/.test(beneficiary.email)||!/^\\+?[0-9]{7,15}$/.test(beneficiary.mobileNumber.replace(/[\\s()-]/g,""))||!beneficiary.recipientAddress) throw new Error("Complete the required South African beneficiary details.");
    }
  } else if(method==="mobile_money") {
    const network=route.mobile.find(x=>x.code===String(body.mobileNetwork||""));
    if(!network) throw new Error("Choose a mobile-money network supported in this country.");
    mobileNetwork=network.code; bank=network.name; bankCode=network.code;
    const mobileDigits=accountNumber.replace(/\\D/g,"");
    if(!/^[0-9]{7,15}$/.test(mobileDigits)) throw new Error("Enter a valid mobile number with country code.");
    accountNumber="+"+mobileDigits;
    const resolved=await resolveFlutterwaveAccount(payoutCountry,mobileDigits,bankCode,"mobile_money");
    if(!resolved.verified||!resolved.accountName) throw new Error("Flutterwave could not verify this mobile-money account.");
    accountName=resolved.accountName;
  } else throw new Error("Choose a supported payout method.");
  const details={accountName,bank,bankCode,accountNumber,country:payoutCountry,residenceCountry,payoutCountry,method,currency,branchCode,mobileNetwork,...beneficiary};
  const {error}=await db.from("payout_accounts").upsert({creator_id:user.id,provider:"flutterwave",account_details:details,fee_agreement_accepted_at:new Date().toISOString(),updated_at:new Date().toISOString()},{onConflict:"creator_id"});
  if(error) throw error;
  return {ok:true};
}
async function requestPayout(user: any) {
  const policy=await getPolicy();
  if(policy.payoutsEnabled===false) throw new Error("Creator payouts are temporarily disabled by the platform administrator.");
  const {data:account,error:accountError}=await db.from("payout_accounts").select("account_details,fee_agreement_accepted_at").eq("creator_id",user.id).maybeSingle();
  if(accountError) throw accountError;
  const details=account?.account_details||{};
  const route=FLW_PAYOUT_ROUTES[String(details.payoutCountry||details.country||"").toUpperCase()];
  if(!account?.fee_agreement_accepted_at||!details.accountNumber||!details.bankCode||!details.accountName||!route) throw new Error("Save your payout details and accept the payout terms first.");
  const now=new Date().toISOString();
  const {error:matureError}=await db.from("earnings").update({status:"available"}).eq("creator_id",user.id).eq("status","pending").lte("available_at",now);
  if(matureError) throw matureError;
  const {data:rows,error:earningsError}=await db.from("earnings").select("id,creator_amount,currency").eq("creator_id",user.id).eq("status","available");
  if(earningsError) throw earningsError;
  if(!rows?.length) throw new Error("There is no available balance to pay out yet.");
  const toNgn=await Promise.all(rows.map((r:any)=>convertCurrency(Number(r.creator_amount||0),String(r.currency||"NGN").toUpperCase(),"NGN")));
  const amountNgn=money(toNgn.reduce((sum:number,value:number)=>sum+value,0));
  const minimum=money(policy.minimumPayout||0);
  if(amountNgn<minimum) throw new Error("Your available balance is below the current minimum payout of "+minimum+" NGN.");
  const payoutCurrency=route.currency;
  const amount=payoutCurrency==="NGN"?amountNgn:await convertCurrency(amountNgn,"NGN",payoutCurrency);
  const sourceCurrencies=[...new Set(rows.map((r:any)=>String(r.currency||"NGN").toUpperCase()))];
  const {data:payout,error:payoutError}=await db.from("payouts").insert({
    creator_id:user.id,amount,currency:payoutCurrency,status:"pending",
    admin_note:"Payout to "+details.payoutCountry+" via "+details.method+" · converted from "+sourceCurrencies.join(", ")
  }).select("id,amount,currency,status,requested_at").single();
  if(payoutError) throw payoutError;
  const ids=rows.map((r:any)=>r.id);
  const {data:reserved,error:reserveError}=await db.from("earnings").update({status:"reserved",payout_id:payout.id}).in("id",ids).eq("status","available").select("id");
  if(reserveError||(reserved||[]).length!==ids.length) {
    await db.from("payouts").delete().eq("id",payout.id);
    throw reserveError||new Error("Could not reserve the available earnings. Refresh and try again.");
  }
  return {ok:true,payout};
}
async function processPayout(adminUser: any, payoutId: string) {
  if(!(await isAdmin(adminUser.id))) throw new Error("Administrator access is required.");
  if(!FLW_SECRET_KEY) throw new Error("Flutterwave secret key is not configured on the payment backend.");
  const {data:payout,error:payoutError}=await db.from("payouts").select("*").eq("id",payoutId).single();
  if(payoutError||!payout) throw new Error("Payout request was not found.");
  if(payout.status!=="pending") throw new Error("Only pending payout requests can be processed.");
  const {data:account,error:accountError}=await db.from("payout_accounts").select("account_details,fee_agreement_accepted_at").eq("creator_id",payout.creator_id).single();
  if(accountError||!account?.fee_agreement_accepted_at) throw new Error("Creator payout account or payout agreement is missing.");
  const details=account.account_details||{};
  const route=FLW_PAYOUT_ROUTES[String(details.payoutCountry||details.country||"").toUpperCase()];
  if(!route||!details.bankCode||!details.accountNumber||!details.accountName||String(payout.currency).toUpperCase()!==route.currency) throw new Error("Creator payout details do not match a supported Flutterwave destination.");
  if(details.method==="mobile_money" && details.payoutCountry==="KE" && !FLW_SENDER_MOBILE_NUMBER) throw new Error("Configure FLW_SENDER_MOBILE_NUMBER in Supabase Edge Function secrets before processing Kenya M-Pesa payouts.");
  if(!FLW_WEBHOOK_HASH) throw new Error("Configure the Flutterwave webhook hash before processing creator payouts.");
  const reference="DENSEPAYOUT"+crypto.randomUUID().replaceAll("-","").toUpperCase();
  const {error:reserveTransferError}=await db.from("payouts").update({
    status:"processing",provider_reference:reference,admin_note:"Transfer submitted to Flutterwave; awaiting transfer confirmation.",updated_at:new Date().toISOString()
  }).eq("id",payout.id).eq("status","pending");
  if(reserveTransferError) throw reserveTransferError;
  const meta:any[]=[];
  if(details.method==="mobile_money" && details.payoutCountry==="KE") {
    meta.push({sender:"Dense",sender_country:"NG",mobile_number:FLW_SENDER_MOBILE_NUMBER});
  }
  if(details.method==="bank" && (details.payoutCountry==="US" || details.currency==="EUR")) {
    if(details.swiftCode) meta.push({swiftCode:details.swiftCode});
    if(details.routingNumber) meta.push({routingNumber:details.routingNumber});
  }
  if(details.payoutCountry==="ZA" && details.method==="bank") {
    meta.push({first_name:details.firstName,last_name:details.lastName,email:details.email,mobile_number:details.mobileNumber,recipient_address:details.recipientAddress,beneficiary_country:"ZA"});
  }
  const transferBody:any={
    account_bank:details.bankCode,account_number:details.accountNumber,amount:money(payout.amount),currency:payout.currency,
    reference,narration:"Dense creator earnings payout",beneficiary_name:details.accountName,debit_currency:"NGN"
  };
  if(details.branchCode) transferBody.destination_branch_code=details.branchCode;
  if(meta.length) transferBody.meta=meta;
  const response=await fetch("https://api.flutterwave.com/v3/transfers",{
    method:"POST",headers:{Authorization:"Bearer "+FLW_SECRET_KEY,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(transferBody)
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.status!=="success") {
    const reason=String(result.message||result.data?.complete_message||"Flutterwave transfer request failed.");
    await db.from("payouts").update({status:"failed",failure_reason:reason,admin_note:reason,updated_at:new Date().toISOString()}).eq("id",payout.id);
    await db.from("earnings").update({status:"available",payout_id:null}).eq("payout_id",payout.id);
    throw new Error(reason);
  }
  return {ok:true,status:"processing",reference};
}
async function settleTransfer(event: Record<string, any>) {
  const data = event?.data || {};
  const reference = String(data.reference || data.tx_ref || "");
  if (!reference) return { ignored: true };
  const { data: payout, error } = await db.from("payouts").select("id,status").eq("provider_reference", reference).maybeSingle();
  if (error) throw error;
  if (!payout || payout.status === "paid") return { ignored: true };
  const providerStatus = String(data.status || event?.event || "").toLowerCase();
  const success = providerStatus.includes("success") || providerStatus === "successful";
  if (success) {
    const { error: pError } = await db.from("payouts").update({ status: "paid", processed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", payout.id);
    if (pError) throw pError;
    const { error: eError } = await db.from("earnings").update({ status: "paid" }).eq("payout_id", payout.id);
    if (eError) throw eError;
  } else {
    const { error: pError } = await db.from("payouts").update({ status: "failed", failure_reason: String(data.complete_message || data.status || "Transfer failed"), updated_at: new Date().toISOString() }).eq("id", payout.id);
    if (pError) throw pError;
    const { error: eError } = await db.from("earnings").update({ status: "available", payout_id: null }).eq("payout_id", payout.id);
    if (eError) throw eError;
  }
  return { processed: true, payoutId: payout.id };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const url = new URL(req.url);
    const action = String(body.action || url.searchParams.get("action") || "");

    if (action === "webhook") {
      if (!FLW_WEBHOOK_HASH || req.headers.get("verif-hash") !== FLW_WEBHOOK_HASH) return reply({ error: "Invalid webhook signature." }, 401);
      const event = body;
      const eventId = String(event?.data?.id || event?.id || "");
      const txRef = String(event?.data?.tx_ref || "");
      const { error: eventError } = await db.from("payment_webhook_events").upsert({
        provider: "flutterwave", event_id: eventId || null, provider_reference: txRef || null,
        event_type: String(event?.event || event?.type || "unknown"), payload: event,
      }, { onConflict: "provider,event_id", ignoreDuplicates: true });
      if (eventError) throw eventError;
      const eventType = String(event?.event || "");
      if (eventType === "transfer.completed" || eventType === "transfer.failed") {
        const transferResult = await settleTransfer(event);
        await db.from("payment_webhook_events").update({ processed_at: new Date().toISOString() }).eq("provider", "flutterwave").eq("event_id", eventId);
        return reply({ received: true, ...transferResult });
      }
      if (eventType !== "charge.completed" || !eventId || !txRef) return reply({ received: true });
      const { data: payment, error } = await db.from("payments").select("*").eq("provider_reference", txRef).maybeSingle();
      if (error) throw error;
      if (!payment) return reply({ received: true, ignored: true });
      const verification = await verifyFlutterwave(eventId, payment);
      await settlePayment(payment, verification);
      await db.from("payment_webhook_events").update({ processed_at: new Date().toISOString() }).eq("provider", "flutterwave").eq("event_id", eventId);
      return reply({ received: true, processed: true });
    }

    if (action === "get-currency-rates") {
      const fromCurrency = String(body.fromCurrency || "").toUpperCase();
      const toCurrency = String(body.toCurrency || "").toUpperCase();
      if (!fromCurrency || !toCurrency) return reply({ error: "Choose both source and destination currencies." }, 400);
      const quote = await getFlutterwaveRate(fromCurrency, toCurrency);
      return reply({ ok: true, ...quote });
    }

    const user = await getUser(req);
    if (action === "create-checkout") return reply(await createCheckout(user, body));
    if (action === "get-payout-options") return reply(await getPayoutOptions(user, body));
    if (action === "resolve-payout-account") { const country=String(body.country||"").toUpperCase(); const accountNumber=String(body.accountNumber||"").trim().replace(/\\s+/g,""); const bankCode=String(body.bankCode||"").trim(); const method=String(body.method||"bank"); if(method==="bank"&&!FLW_PAYOUT_ROUTES[country]?.bank) throw new Error("Bank payouts are not available for this country."); if(method==="mobile_money"&&!FLW_PAYOUT_ROUTES[country]?.mobile?.length) throw new Error("Mobile-money payouts are not available for this country."); if(!accountNumber||!/^[A-Za-z0-9-]{4,34}$/.test(accountNumber)) throw new Error("Enter a valid account number or IBAN."); if(!bankCode) return reply({ok:true,requiresBankSelection:true}); const resolved=await resolveFlutterwaveAccount(country,accountNumber,bankCode,method); return reply({ok:true,...resolved}); }
    if (action === "get-payout-branches") { const branches=await flutterwaveBranches(String(body.bankId||"")); return reply({ok:true,branches:branches.map(b=>({code:String(b.branch_code||""),name:String(b.branch_name||""),swiftCode:String(b.swift_code||b.bic||"")})).filter(b=>b.code&&b.name)}); }
    if (action === "quote-ad-fee") return reply(await quoteAdFee(user, body));
    if (action === "save-payout-account") return reply(await savePayoutAccount(user, body));
    if (action === "request-payout") return reply(await requestPayout(user));
    if (action === "process-payout") return reply(await processPayout(user, String(body.payoutId || "")));
    if (action === "verify-payment") {
      const txRef = String(body.txRef || "");
      const transactionId = String(body.transactionId || "");
      if (!txRef || !transactionId) return reply({ error: "Missing payment verification reference." }, 400);
      const { data: payment, error } = await db.from("payments").select("*").eq("provider_reference", txRef).eq("user_id", user.id).single();
      if (error || !payment) return reply({ error: "Payment record was not found for this account." }, 404);
      if (payment.status === "successful") return reply({ ok: true, alreadyProcessed: true });
      const verification = await verifyFlutterwave(transactionId, payment);
      return reply(await settlePayment(payment, verification));
    }
    if (action === "payment-status") {
      const txRef = String(body.txRef || "");
      const { data, error } = await db.from("payments").select("status,amount,currency,verified_at").eq("provider_reference", txRef).eq("user_id", user.id).single();
      if (error || !data) return reply({ error: "Payment record not found." }, 404);
      return reply({ ok: true, payment: data });
    }
    return reply({ error: "Unknown payment action." }, 400);
  } catch (error) {
    console.error("[Artistic payments]", error);
    return reply({ error: error instanceof Error ? error.message : "Payment request failed." }, 400);
  }
});