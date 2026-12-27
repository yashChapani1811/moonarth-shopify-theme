#!/usr/bin/env node
// Copies store content from the dev store (source) to the client store (target)
// with the Shopify Admin GraphQL API.
//
// What it copies, in this order:
//   1. Metafield definitions (products, variants, collections, pages)
//   2. Products: options, variants, prices, SKUs, images, metafields, SEO
//   3. Collections: smart rules or manual product lists, image, SEO, metafields
//   4. Pages: body, template, SEO, metafields
//   5. Navigation menus (main menu, footer, ...), links re-pointed at the target's items
//   6. URL redirects
//   7. Theme photos: the Files images that templates/, sections/ and config/ use
//
// Everything is matched by handle (redirects by path, metafield definitions by
// namespace.key), so running it again updates what is there instead of making
// duplicates. It never deletes anything in the target store.
//
// Env:
//   SOURCE_STORE, TARGET_STORE                  e.g. abc123.myshopify.com (or just abc123)
//   SOURCE_CLIENT_ID, SOURCE_CLIENT_SECRET      Dev Dashboard app credentials (client credentials grant)
//   TARGET_CLIENT_ID, TARGET_CLIENT_SECRET
//   SOURCE_ACCESS_TOKEN / TARGET_ACCESS_TOKEN   optional: a fixed shpat_ token instead of client ID/secret
//   ONLY        optional, comma list of: files,definitions,products,collections,pages,menus,redirects (default all).
//               Also "variant-photos": only links variants to their photos on products
//               that are already in the target store, and changes nothing else
//   HANDLES     optional, comma list of product and collection handles as they are in the
//               target store: only those products and collections are copied
//   DRY_RUN     "true" = read both stores and report what would change, write nothing
//   STRIP_HANDLE_PREFIX  optional, removed from product handles in the target, e.g. "moonarth-"
//   RENAME_BRAND         optional, "Old=>New", applied to product vendor, SEO and image alt text
//   API_VERSION optional, default 2026-10
//
// Needs Node 18+ (built-in fetch). No npm packages.

const API_VERSION = process.env.API_VERSION || "2026-10";
const HANDLES = new Set((process.env.HANDLES || "").split(",").map((h) => h.trim()).filter(Boolean));
const wanted = (h) => !HANDLES.size || HANDLES.has(h);
const DRY_RUN = String(process.env.DRY_RUN || "").toLowerCase() === "true";
const ALL_STEPS = ["files", "definitions", "products", "collections", "pages", "menus", "redirects"];
const ONLY = (process.env.ONLY || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const STEPS = ONLY.length ? ONLY : ALL_STEPS;
for (const s of STEPS) {
  if (!ALL_STEPS.includes(s) && s !== "variant-photos") fail(`Unknown step "${s}" in ONLY. Use: ${ALL_STEPS.join(", ")}`);
}

// Metafield types whose value holds IDs from the source store. They are written
// after everything else exists, with the IDs swapped for the target's.
const REF_TYPES = new Set([
  "product_reference", "list.product_reference",
  "collection_reference", "list.collection_reference",
  "page_reference", "list.page_reference",
  "variant_reference", "list.variant_reference",
]);
// Reference types this script can't map (their targets live outside what it copies).
const UNMAPPABLE_REF = /(metaobject_reference|mixed_reference|file_reference|article_reference|customer_reference|company_reference)$/;
// Namespaces owned by Shopify or apps. Their definitions can't be created by us.
// Shopify-managed items each store has its own copy of.
const SKIP_PAGES = new Set(["data-sharing-opt-out"]);
const SKIP_MENUS = new Set(["customer-account-main-menu"]);
const SKIP_DEF_NAMESPACE = /^(shopify|shopify--|app--|\$app)/;

const STRIP_HANDLE_PREFIX = process.env.STRIP_HANDLE_PREFIX || "";
const [BRAND_OLD, BRAND_NEW] = (process.env.RENAME_BRAND || "").split("=>").map((x) => x.trim());
// Product handle in the target store.
const targetHandle = (h) => (STRIP_HANDLE_PREFIX && h.startsWith(STRIP_HANDLE_PREFIX) ? h.slice(STRIP_HANDLE_PREFIX.length) : h);
const brand = (t) => (t && BRAND_OLD && BRAND_NEW ? t.replaceAll(BRAND_OLD, BRAND_NEW) : t);
// Collections that hold no products in the source get these rules in the
// target, so new products join them automatically.
const SMART_WHEN_EMPTY = {
  "engagement-rings": { appliedDisjunctively: false, rules: [{ column: "TYPE", relation: "EQUALS", condition: "Engagement Ring" }] },
};

const stats = {};
const warnings = [];
const bump = (k) => (stats[k] = (stats[k] || 0) + 1);
const warn = (msg) => { warnings.push(msg); console.log(`  ! ${msg}`); };
function fail(msg) { console.error(`ERROR: ${msg}`); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- API client

function normStore(s, name) {
  if (!s) fail(`${name} is not set`);
  s = s.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return s.includes(".") ? s : `${s}.myshopify.com`;
}

const STORE_LABEL = { SOURCE: "source (dev store)", TARGET: "target (client store)" };

// Returns the token, or an error message (so both stores can be checked in one run).
async function getToken(store, prefix) {
  const fixed = process.env[`${prefix}_ACCESS_TOKEN`];
  if (fixed) return { token: fixed.trim() };
  const id = process.env[`${prefix}_CLIENT_ID`];
  const secret = process.env[`${prefix}_CLIENT_SECRET`];
  if (!id || !secret) return { error: `Set ${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET (or ${prefix}_ACCESS_TOKEN)` };
  const res = await fetch(`https://${store}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id.trim(), client_secret: secret.trim() }),
  });
  const text = await res.text();
  if (!res.ok) {
    let hint = "Check the Client ID and Secret.";
    if (text.includes("app_not_installed")) hint = "The app with this Client ID isn't installed on this store. In the Dev Dashboard opened from THIS store's admin, open the app > Home > Install app, and check the store secret and the Client ID belong to the same store.";
    if (text.includes("shop_not_permitted")) hint = "The app was created in a different organization. Create it from this store's own admin: Settings > Apps > Develop apps.";
    if (text.includes("application_cannot_be_found")) hint = "No app has this Client ID. Re-copy it from the app's Settings page.";
    return { error: `Could not get a token for the ${STORE_LABEL[prefix]} (HTTP ${res.status}): ${text.slice(0, 300)}\n  ${hint}` };
  }
  const json = JSON.parse(text);
  console.log(`  ${STORE_LABEL[prefix]}: token scopes = ${json.scope}`);
  return { token: json.access_token };
}

function client(store, token, label) {
  return async function gql(query, variables = {}, attempt = 0) {
    let res;
    try {
      res = await fetch(`https://${store}/admin/api/${API_VERSION}/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
        body: JSON.stringify({ query, variables }),
      });
    } catch (e) {
      if (attempt < 5) { await sleep(2000 * (attempt + 1)); return gql(query, variables, attempt + 1); }
      throw e;
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt < 6) { await sleep(2000 * (attempt + 1)); return gql(query, variables, attempt + 1); }
    }
    const text = await res.text();
    if (!res.ok) throw new Error(`${label} HTTP ${res.status}: ${text.slice(0, 500)}`);
    const json = JSON.parse(text);
    if (json.errors?.length) {
      const throttled = json.errors.some((e) => e.extensions?.code === "THROTTLED");
      if (throttled && attempt < 10) { await sleep(1500 * (attempt + 1)); return gql(query, variables, attempt + 1); }
      throw new Error(`${label} GraphQL error: ${JSON.stringify(json.errors).slice(0, 800)}`);
    }
    // Stay under the cost bucket.
    const t = json.extensions?.cost?.throttleStatus;
    if (t && t.currentlyAvailable < 300) {
      await sleep(Math.ceil(((300 - t.currentlyAvailable) / (t.restoreRate || 50)) * 1000));
    }
    return json.data;
  };
}

// Read every page of a connection. `path` is the field chain to the connection.
async function all(gql, query, path, variables = {}) {
  const out = [];
  let after = null;
  do {
    const data = await gql(query, { ...variables, after });
    const conn = path.split(".").reduce((o, k) => o?.[k], data);
    if (!conn) break;
    out.push(...conn.nodes);
    after = conn.pageInfo.hasNextPage ? conn.pageInfo.endCursor : null;
  } while (after);
  return out;
}

function userErrors(payload, what) {
  const errs = payload?.userErrors || [];
  if (errs.length) {
    warn(`${what}: ${errs.map((e) => `${(e.field || []).join(".")} ${e.message}`.trim()).join("; ")}`);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- shared state

let src, dst;
// Source GID -> handle, filled as we read the source store.
const srcHandle = { Product: new Map(), Collection: new Map(), Page: new Map() };
const srcVariant = new Map(); // source variant GID -> { productHandle, title }
// handle -> target GID, filled as we read/write the target store.
const dstId = { Product: new Map(), Collection: new Map(), Page: new Map() };
const deferredRefs = []; // { ownerType, handle, variantTitle?, mf }
let targetOnlineStore = null;

const gidType = (gid) => (gid || "").split("/")[3];

function splitMetafields(nodes, ownerType, handle, variantTitle) {
  const now = [];
  for (const mf of nodes || []) {
    if (REF_TYPES.has(mf.type)) {
      deferredRefs.push({ ownerType, handle, variantTitle, mf });
    } else if (UNMAPPABLE_REF.test(mf.type)) {
      warn(`${ownerType} ${handle}${variantTitle ? ` / ${variantTitle}` : ""}: skipped metafield ${mf.namespace}.${mf.key} (${mf.type} points at store-specific data, set it in the client admin)`);
    } else {
      now.push({ namespace: mf.namespace, key: mf.key, type: mf.type, value: mf.value });
    }
  }
  return now;
}

// ---------------------------------------------------------------- 1. metafield definitions

const DEF_OWNERS = ["PRODUCT", "PRODUCTVARIANT", "COLLECTION", "PAGE"];
const Q_DEFS = `query($owner: MetafieldOwnerType!, $after: String) {
  metafieldDefinitions(ownerType: $owner, first: 100, after: $after) {
    nodes { id name namespace key description type { name } validations { name value }
            pinnedPosition access { storefront } }
    pageInfo { hasNextPage endCursor } } }`;
const srcDefIdToKey = new Map(); // source definition GID -> "OWNER:ns.key"
const dstDefByKey = new Map();   // "OWNER:ns.key" -> target definition GID

async function loadDefinitionMaps() {
  for (const owner of DEF_OWNERS) {
    for (const d of await all(src, Q_DEFS, "metafieldDefinitions", { owner })) srcDefIdToKey.set(d.id, `${owner}:${d.namespace}.${d.key}`);
    for (const d of await all(dst, Q_DEFS, "metafieldDefinitions", { owner })) dstDefByKey.set(`${owner}:${d.namespace}.${d.key}`, d.id);
  }
}

async function copyDefinitions() {
  console.log("\n== Metafield definitions");
  for (const owner of DEF_OWNERS) {
    const defs = await all(src, Q_DEFS, "metafieldDefinitions", { owner });
    for (const d of defs) {
      const key = `${owner}:${d.namespace}.${d.key}`;
      if (SKIP_DEF_NAMESPACE.test(d.namespace)) continue;
      if (dstDefByKey.has(key)) { bump("definitions unchanged"); continue; }
      if (UNMAPPABLE_REF.test(d.type.name) && d.validations.some((v) => /gid:\/\//.test(v.value || ""))) {
        warn(`definition ${key} (${d.type.name}) points at a metaobject definition; create it by hand in the client admin`);
        continue;
      }
      console.log(`  + ${key} (${d.type.name})`);
      if (DRY_RUN) { bump("definitions to create"); continue; }
      const def = {
        name: d.name, namespace: d.namespace, key: d.key, description: d.description, ownerType: owner,
        type: d.type.name,
        validations: d.validations.map((v) => ({ name: v.name, value: v.value })),
        pin: d.pinnedPosition != null,
      };
      if (["PUBLIC_READ", "NONE"].includes(d.access?.storefront)) def.access = { storefront: d.access.storefront };
      const data = await dst(`mutation($d: MetafieldDefinitionInput!) {
        metafieldDefinitionCreate(definition: $d) { createdDefinition { id } userErrors { field message code } } }`, { d: def });
      const p = data.metafieldDefinitionCreate;
      if (!userErrors(p, `definition ${key}`)) { dstDefByKey.set(key, p.createdDefinition.id); bump("definitions created"); }
    }
  }
}

// ---------------------------------------------------------------- 2. products

const Q_SRC_PRODUCTS = `query($after: String) {
  products(first: 5, after: $after, sortKey: ID) {
    nodes {
      id handle title descriptionHtml vendor productType tags status templateSuffix
      category { id }
      seo { title description }
      options { name position optionValues { name } }
      media(first: 50) { nodes { id mediaContentType alt
        ... on MediaImage { image { url } }
        ... on Video { originalSource { url } }
        ... on ExternalVideo { originUrl }
        ... on Model3d { originalSource { url } } } }
      metafields(first: 50) { nodes { namespace key type value } }
      variantsCount { count }
    }
    pageInfo { hasNextPage endCursor } } }`;
const Q_SRC_VARIANTS = `query($id: ID!, $after: String) {
  product(id: $id) { variants(first: 50, after: $after) {
    nodes { id title sku barcode price compareAtPrice taxable inventoryPolicy position
      selectedOptions { name value }
      media(first: 1) { nodes { id } }
      inventoryItem { tracked requiresShipping measurement { weight { unit value } } }
      metafields(first: 10) { nodes { namespace key type value } } }
    pageInfo { hasNextPage endCursor } } } }`;
const Q_DST_PRODUCT = `query($handle: String!) {
  productByIdentifier(identifier: { handle: $handle }) { id mediaCount { count }
    variants(first: 250) { nodes { id selectedOptions { name value } } } } }`;
const optKey = (opts) => opts.map((o) => `${o.name}=${o.value}`).join("|");

function mediaInput(m) {
  if (m.mediaContentType === "IMAGE" && m.image?.url) return { originalSource: m.image.url, alt: brand(m.alt) || "", contentType: "IMAGE" };
  if (m.mediaContentType === "VIDEO" && m.originalSource?.url) return { originalSource: m.originalSource.url, alt: brand(m.alt) || "", contentType: "VIDEO" };
  if (m.mediaContentType === "EXTERNAL_VIDEO" && m.originUrl) return { originalSource: m.originUrl, alt: brand(m.alt) || "", contentType: "EXTERNAL_VIDEO" };
  if (m.mediaContentType === "MODEL_3D" && m.originalSource?.url) return { originalSource: m.originalSource.url, alt: brand(m.alt) || "", contentType: "MODEL_3D" };
  return null;
}

async function getOnlineStorePublication() {
  if (targetOnlineStore !== null) return targetOnlineStore;
  const data = await dst(`{ publications(first: 50) { nodes { id name } } }`);
  const p = data.publications.nodes.find((n) => n.name === "Online Store");
  if (!p) warn("Online Store sales channel not found in the target store; products and collections will not be published to it");
  targetOnlineStore = p?.id || "";
  return targetOnlineStore;
}

async function publish(id, what) {
  const pub = await getOnlineStorePublication();
  if (!pub || DRY_RUN) return;
  const data = await dst(`mutation($id: ID!, $pub: ID!) {
    publishablePublish(id: $id, input: [{ publicationId: $pub }]) { userErrors { field message } } }`, { id, pub });
  userErrors(data.publishablePublish, `publish ${what}`);
}

// Links each variant to its photo (yellow, white, rose). Photos match by position,
// and a variant that already has a photo in the target store is left alone.
async function copyVariantPhotos(p, variants, id) {
  const wantPos = new Map();
  for (const v of variants) {
    const mid = v.media.nodes[0]?.id;
    const pos = mid ? p.media.nodes.findIndex((m) => m.id === mid) : -1;
    if (pos >= 0) wantPos.set(optKey(v.selectedOptions), pos);
  }
  if (!wantPos.size) return;
  let t;
  for (let i = 0; i < 20; i++) {
    t = (await dst(`query($id: ID!) { product(id: $id) { media(first: 50) { nodes { id status ... on MediaImage { image { url } } } }
      variants(first: 250) { nodes { id selectedOptions { name value } media(first: 1) { nodes { id } } } } } }`, { id })).product;
    if (t.media.nodes.every((m) => m.status === "READY" || m.status === "FAILED")) break;
    await sleep(2000);
  }
  if (t.media.nodes.length !== p.media.nodes.length) return warn(`product ${p.handle}: photo counts differ, variant photos not linked`);
  // Same photos in the same order? Shopify may add its own ID to a file name.
  const num = (m) => m.image?.url.split("?")[0].split("/").pop().match(/-(\d+)(?=[_.])/)?.[1];
  if (t.media.nodes.some((m, i) => num(m) !== num(p.media.nodes[i]))) return warn(`product ${p.handle}: photo order differs, variant photos not linked`);
  const updates = [];
  for (const v of t.variants.nodes) {
    const m = t.media.nodes[wantPos.get(optKey(v.selectedOptions))];
    if (!m || v.media.nodes.length) continue;
    if (m.status !== "READY") { warn(`product ${p.handle}: a variant photo isn't ready, run again`); continue; }
    updates.push({ id: v.id, mediaId: m.id });
  }
  if (!updates.length) return;
  if (DRY_RUN) { bump("products to link variant photos on"); return; }
  const data = await dst(`mutation($id: ID!, $variants: [ProductVariantsBulkInput!]!) {
    productVariantsBulkUpdate(productId: $id, variants: $variants) { userErrors { field message } } }`, { id, variants: updates });
  if (!userErrors(data.productVariantsBulkUpdate, `product ${p.handle} variant photos`)) bump("products with variant photos linked");
}

async function linkVariantPhotos() {
  console.log("\n== Variant photos");
  for (const p of await all(src, Q_SRC_PRODUCTS, "products")) {
    p.handle = targetHandle(p.handle);
    if (!wanted(p.handle)) continue;
    const existing = (await dst(Q_DST_PRODUCT, { handle: p.handle })).productByIdentifier;
    if (!existing) { warn(`product ${p.handle} isn't in the client store`); continue; }
    await copyVariantPhotos(p, await all(src, Q_SRC_VARIANTS, "product.variants", { id: p.id }), existing.id);
  }
}

async function copyProducts() {
  console.log("\n== Products");
  const products = await all(src, Q_SRC_PRODUCTS, "products");
  for (const p of products) {
    p.handle = targetHandle(p.handle);
    if (!wanted(p.handle)) continue;
    srcHandle.Product.set(p.id, p.handle);
    const variants = await all(src, Q_SRC_VARIANTS, "product.variants", { id: p.id });
    for (const v of variants) srcVariant.set(v.id, { productHandle: p.handle, title: v.title });

    const existing = (await dst(Q_DST_PRODUCT, { handle: p.handle })).productByIdentifier;
    const media = p.media.nodes.map(mediaInput).filter(Boolean);
    // Keep the client store's variant IDs stable across runs (carts, links).
    const dstVariantIds = new Map((existing?.variants.nodes || []).map((v) => [optKey(v.selectedOptions), v.id]));

    const input = {
      handle: p.handle, title: p.title, descriptionHtml: p.descriptionHtml, vendor: brand(p.vendor),
      productType: p.productType, tags: p.tags, status: p.status,
      templateSuffix: p.templateSuffix || null,
      seo: { title: brand(p.seo?.title) || null, description: brand(p.seo?.description) || null },
      productOptions: [...p.options].sort((a, b) => a.position - b.position)
        .map((o) => ({ name: o.name, values: o.optionValues.map((v) => ({ name: v.name })) })),
      variants: variants.sort((a, b) => a.position - b.position).map((v) => {
        const vi = {
          optionValues: v.selectedOptions.map((s) => ({ optionName: s.name, name: s.value })),
          price: v.price, compareAtPrice: v.compareAtPrice, sku: v.sku || null, barcode: v.barcode || null,
          taxable: v.taxable, inventoryPolicy: v.inventoryPolicy,
          inventoryItem: { tracked: v.inventoryItem?.tracked ?? false, requiresShipping: v.inventoryItem?.requiresShipping ?? true },
          metafields: splitMetafields(v.metafields.nodes, "variant", p.handle, v.title),
        };
        const vid = dstVariantIds.get(optKey(v.selectedOptions));
        if (vid) vi.id = vid;
        const w = v.inventoryItem?.measurement?.weight;
        if (w && w.value != null) vi.inventoryItem.measurement = { weight: { unit: w.unit, value: w.value } };
        return vi;
      }),
      metafields: splitMetafields(p.metafields.nodes, "product", p.handle),
    };
    if (p.category?.id) input.category = p.category.id;
    // Images: send them on create. On later runs only if the counts differ, so
    // the client store doesn't re-download every image each time.
    const sendMedia = !existing || existing.mediaCount.count !== media.length;
    if (sendMedia && media.length) input.files = media;

    console.log(`  ${existing ? "~" : "+"} ${p.handle} (${variants.length} variants, ${media.length} media${sendMedia ? "" : ", media kept"})`);
    if (DRY_RUN) { bump(existing ? "products to update" : "products to create"); if (existing) dstId.Product.set(p.handle, existing.id); continue; }

    const data = await dst(`mutation($input: ProductSetInput!, $identifier: ProductSetIdentifiers) {
      productSet(synchronous: true, input: $input, identifier: $identifier) {
        product { id } userErrors { field message code } } }`,
      { input, identifier: existing ? { id: existing.id } : null });
    const r = data.productSet;
    if (userErrors(r, `product ${p.handle}`) || !r.product) continue;
    dstId.Product.set(p.handle, r.product.id);
    bump(existing ? "products updated" : "products created");
    await copyVariantPhotos(p, variants, r.product.id);
    if (p.status === "ACTIVE") await publish(r.product.id, `product ${p.handle}`);
  }
}

// ---------------------------------------------------------------- 3. collections

const Q_SRC_COLLECTIONS = `query($after: String) {
  collections(first: 10, after: $after, sortKey: ID) {
    nodes { id handle title descriptionHtml templateSuffix sortOrder
      seo { title description }
      image { url altText }
      ruleSet { appliedDisjunctively rules { column relation condition
        conditionObject { ... on CollectionRuleMetafieldCondition { metafieldDefinition { id } } } } }
      metafields(first: 30) { nodes { namespace key type value } } }
    pageInfo { hasNextPage endCursor } } }`;
const Q_COLLECTION_PRODUCTS = `query($id: ID!, $after: String) {
  collection(id: $id) { products(first: 250, after: $after) { nodes { id handle } pageInfo { hasNextPage endCursor } } } }`;

async function ensureProductIds() {
  // When "collections" or "menus" runs without "products", look the products up.
  if (srcHandle.Product.size && !HANDLES.size) return;
  const list = await all(src, `query($after: String) { products(first: 250, after: $after) { nodes { id handle } pageInfo { hasNextPage endCursor } } }`, "products");
  for (const p of list) srcHandle.Product.set(p.id, targetHandle(p.handle));
  const tlist = await all(dst, `query($after: String) { products(first: 250, after: $after) { nodes { id handle } pageInfo { hasNextPage endCursor } } }`, "products");
  for (const p of tlist) dstId.Product.set(p.handle, p.id);
}

// Repeats the source store's hand-set product order (sortOrder MANUAL) in the target.
async function copyProductOrder(c, id) {
  const q = `query($id: ID!, $after: String) { collection(id: $id) {
    products(first: 250, after: $after, sortKey: COLLECTION_DEFAULT) { nodes { id handle } pageInfo { hasNextPage endCursor } } } }`;
  const want = (await all(src, q, "collection.products", { id: c.id })).map((n) => targetHandle(n.handle));
  // Smart collections fill in the background, so wait until the products are there.
  let have = [];
  for (let i = 0; i < 15; i++) {
    have = await all(dst, q, "collection.products", { id });
    const got = new Set(have.map((n) => n.handle));
    if (want.every((h) => got.has(h))) break;
    await sleep(2000);
  }
  const ids = new Map(have.map((n) => [n.handle, n.id]));
  const missing = want.filter((h) => !ids.has(h));
  if (missing.length) warn(`collection ${c.handle}: ${missing.length} products aren't in it in the client store, so the order may differ (${missing.slice(0, 5).join(", ")})`);
  const now = have.map((n) => n.handle);
  const moves = [];
  want.filter((h) => ids.has(h)).forEach((h, i) => {
    if (now[i] === h) return;
    now.splice(now.indexOf(h), 1);
    now.splice(i, 0, h);
    moves.push({ id: ids.get(h), newPosition: String(i) });
  });
  for (let i = 0; i < moves.length; i += 250) {
    const data = await dst(`mutation($id: ID!, $moves: [MoveInput!]!) {
      collectionReorderProducts(id: $id, moves: $moves) { job { id } userErrors { field message } } }`, { id, moves: moves.slice(i, i + 250) });
    if (userErrors(data.collectionReorderProducts, `collection ${c.handle} order`)) return;
    // Each batch starts from the order the one before it left.
    const job = data.collectionReorderProducts.job?.id;
    for (let n = 0; job && n < 30; n++) {
      if ((await dst(`query($id: ID!) { job(id: $id) { done } }`, { id: job })).job?.done) break;
      await sleep(1000);
    }
  }
  if (moves.length) bump("collections reordered");
}

async function copyCollections() {
  console.log("\n== Collections");
  await ensureProductIds();
  const cols = await all(src, Q_SRC_COLLECTIONS, "collections");
  for (const c of cols) {
    srcHandle.Collection.set(c.id, c.handle);
    if (!wanted(c.handle)) continue;
    const smart = SMART_WHEN_EMPTY[c.handle];
    if (smart) {
      const inside = await src(Q_COLLECTION_PRODUCTS, { id: c.id, after: null });
      if (!inside.collection.products.nodes.length) c.ruleSet = smart;
    }
    const existing = (await dst(`query($handle: String!) {
      collectionByIdentifier(identifier: { handle: $handle }) { id image { url } ruleSet { appliedDisjunctively } } }`, { handle: c.handle })).collectionByIdentifier;

    const input = {
      title: c.title, handle: c.handle, descriptionHtml: c.descriptionHtml,
      templateSuffix: c.templateSuffix || null, sortOrder: c.sortOrder,
      seo: { title: c.seo?.title || null, description: c.seo?.description || null },
      metafields: splitMetafields(c.metafields.nodes, "collection", c.handle),
    };
    if (c.image?.url && !existing?.image) input.image = { src: c.image.url, altText: c.image.altText || "" };
    if (c.ruleSet) {
      const rules = [];
      for (const r of c.ruleSet.rules) {
        const rule = { column: r.column, relation: r.relation, condition: r.condition };
        const defId = r.conditionObject?.metafieldDefinition?.id;
        if (defId) {
          const target = dstDefByKey.get(srcDefIdToKey.get(defId));
          if (!target) { warn(`collection ${c.handle}: rule uses a metafield definition missing in the target store, rule skipped`); continue; }
          rule.conditionObjectId = target;
        }
        rules.push(rule);
      }
      input.ruleSet = { appliedDisjunctively: c.ruleSet.appliedDisjunctively, rules };
    }
    if (existing && !!existing.ruleSet !== !!c.ruleSet) {
      warn(`collection ${c.handle}: one store has it as smart, the other as manual. Delete it in the client store and run again to recreate it`);
      continue;
    }

    console.log(`  ${existing ? "~" : "+"} ${c.handle} (${c.ruleSet ? "smart" : "manual"})`);
    if (DRY_RUN) { bump(existing ? "collections to update" : "collections to create"); if (existing) dstId.Collection.set(c.handle, existing.id); continue; }

    let id;
    if (existing) {
      const data = await dst(`mutation($input: CollectionInput!) {
        collectionUpdate(input: $input) { collection { id } userErrors { field message } } }`, { input: { ...input, id: existing.id } });
      if (userErrors(data.collectionUpdate, `collection ${c.handle}`)) continue;
      id = existing.id; bump("collections updated");
    } else {
      const data = await dst(`mutation($input: CollectionInput!) {
        collectionCreate(input: $input) { collection { id } userErrors { field message } } }`, { input });
      if (userErrors(data.collectionCreate, `collection ${c.handle}`) || !data.collectionCreate.collection) continue;
      id = data.collectionCreate.collection.id; bump("collections created");
    }
    dstId.Collection.set(c.handle, id);

    if (!c.ruleSet) {
      // Manual collection: add the products it has in the source store.
      const want = (await all(src, Q_COLLECTION_PRODUCTS, "collection.products", { id: c.id })).map((n) => targetHandle(n.handle));
      const have = new Set((await all(dst, Q_COLLECTION_PRODUCTS, "collection.products", { id })).map((n) => n.handle));
      const add = [];
      for (const h of want) {
        if (have.has(h)) continue;
        const pid = dstId.Product.get(h);
        if (pid) add.push(pid); else warn(`collection ${c.handle}: product ${h} isn't in the client store yet`);
      }
      for (let i = 0; i < add.length; i += 250) {
        const data = await dst(`mutation($id: ID!, $ids: [ID!]!) {
          collectionAddProducts(id: $id, productIds: $ids) { userErrors { field message } } }`, { id, ids: add.slice(i, i + 250) });
        userErrors(data.collectionAddProducts, `collection ${c.handle} add products`);
      }
    }
    if (c.sortOrder === "MANUAL") await copyProductOrder(c, id);
    await publish(id, `collection ${c.handle}`);
  }
}

// ---------------------------------------------------------------- 4. pages

const Q_PAGES = `query($after: String) {
  pages(first: 50, after: $after) { nodes { id handle title body isPublished templateSuffix
    metafields(first: 30) { nodes { namespace key type value } } }
    pageInfo { hasNextPage endCursor } } }`;

async function copyPages() {
  console.log("\n== Pages");
  const pages = await all(src, Q_PAGES, "pages");
  const targets = await all(dst, Q_PAGES, "pages");
  const byHandle = new Map(targets.map((t) => [t.handle, t.id]));
  for (const p of pages) {
    srcHandle.Page.set(p.id, p.handle);
    if (SKIP_PAGES.has(p.handle)) continue;
    const id = byHandle.get(p.handle);
    const page = {
      title: p.title, handle: p.handle, body: p.body, isPublished: p.isPublished,
      templateSuffix: p.templateSuffix || null,
      metafields: splitMetafields(p.metafields.nodes, "page", p.handle),
    };
    console.log(`  ${id ? "~" : "+"} ${p.handle}${p.templateSuffix ? ` (template page.${p.templateSuffix})` : ""}`);
    if (DRY_RUN) { bump(id ? "pages to update" : "pages to create"); if (id) dstId.Page.set(p.handle, id); continue; }
    if (id) {
      const data = await dst(`mutation($id: ID!, $page: PageUpdateInput!) {
        pageUpdate(id: $id, page: $page) { page { id } userErrors { field message } } }`, { id, page });
      if (!userErrors(data.pageUpdate, `page ${p.handle}`)) { dstId.Page.set(p.handle, id); bump("pages updated"); }
    } else {
      const data = await dst(`mutation($page: PageCreateInput!) {
        pageCreate(page: $page) { page { id } userErrors { field message } } }`, { page });
      if (!userErrors(data.pageCreate, `page ${p.handle}`) && data.pageCreate.page) {
        dstId.Page.set(p.handle, data.pageCreate.page.id); bump("pages created");
      }
    }
  }
  for (const t of targets) if (!dstId.Page.has(t.handle)) dstId.Page.set(t.handle, t.id);
}

async function ensureCollectionAndPageIds() {
  if (!srcHandle.Collection.size) {
    for (const c of await all(src, `query($after: String) { collections(first: 250, after: $after) { nodes { id handle } pageInfo { hasNextPage endCursor } } }`, "collections")) srcHandle.Collection.set(c.id, c.handle);
  }
  if (!dstId.Collection.size) {
    for (const c of await all(dst, `query($after: String) { collections(first: 250, after: $after) { nodes { id handle } pageInfo { hasNextPage endCursor } } }`, "collections")) dstId.Collection.set(c.handle, c.id);
  }
  const pageQ = `query($after: String) { pages(first: 250, after: $after) { nodes { id handle } pageInfo { hasNextPage endCursor } } }`;
  if (!srcHandle.Page.size) for (const p of await all(src, pageQ, "pages")) srcHandle.Page.set(p.id, p.handle);
  if (!dstId.Page.size) for (const p of await all(dst, pageQ, "pages")) dstId.Page.set(p.handle, p.id);
}

// Source GID -> target GID, for products, collections and pages.
function mapId(gid) {
  const type = gidType(gid);
  const handle = srcHandle[type]?.get(gid);
  return handle ? dstId[type].get(handle) || null : null;
}

// ---------------------------------------------------------------- 5. menus

const ITEM_FIELDS = "title type url resourceId tags";
const Q_MENUS = `query($after: String) {
  menus(first: 50, after: $after) { nodes { id handle title
    items { ${ITEM_FIELDS} items { ${ITEM_FIELDS} items { ${ITEM_FIELDS} } } } }
    pageInfo { hasNextPage endCursor } } }`;

function mapMenuItems(items, menu) {
  // Customer account links contain the store's own ID, so they can't be copied.
  return (items || []).filter((it) => it.type !== "CUSTOMER_ACCOUNT_PAGE").map((it) => {
    const out = { title: it.title, type: it.type, tags: it.tags || [], items: mapMenuItems(it.items, menu) };
    if (it.resourceId) {
      const id = mapId(it.resourceId);
      if (id) out.resourceId = id;
      else if (it.url) {
        // Blogs, policies etc.: keep the link as a plain URL path.
        out.type = "HTTP";
        out.url = it.url.replace(/^https?:\/\/[^/]+/, "") || "/";
        const sysPage = it.type === "PAGE" && SKIP_PAGES.has(srcHandle.Page.get(it.resourceId));
        if (!sysPage && !["SHOP_POLICY", "BLOG", "ARTICLE"].includes(it.type)) warn(`menu ${menu}: "${it.title}" points at a ${it.type} that isn't in the client store, linked as ${out.url}`);
      }
    } else if (it.url) {
      // Links to the dev store's own domain become relative paths.
      out.url = it.url.replace(/^https?:\/\/[^/]*myshopify\.com/, "") || "/";
    }
    return out;
  });
}

async function copyMenus() {
  console.log("\n== Navigation menus");
  await ensureProductIds();
  await ensureCollectionAndPageIds();
  const menus = await all(src, Q_MENUS, "menus");
  const targets = new Map((await all(dst, Q_MENUS, "menus")).map((m) => [m.handle, m]));
  for (const m of menus) {
    if (SKIP_MENUS.has(m.handle)) continue;
    const items = mapMenuItems(m.items, m.handle);
    const existing = targets.get(m.handle);
    console.log(`  ${existing ? "~" : "+"} ${m.handle} (${m.items.length} top-level links)`);
    if (DRY_RUN) { bump(existing ? "menus to update" : "menus to create"); continue; }
    if (existing) {
      const data = await dst(`mutation($id: ID!, $title: String!, $handle: String!, $items: [MenuItemUpdateInput!]!) {
        menuUpdate(id: $id, title: $title, handle: $handle, items: $items) { menu { id } userErrors { field message } } }`,
        { id: existing.id, title: m.title, handle: m.handle, items });
      if (!userErrors(data.menuUpdate, `menu ${m.handle}`)) bump("menus updated");
    } else {
      const data = await dst(`mutation($title: String!, $handle: String!, $items: [MenuItemCreateInput!]!) {
        menuCreate(title: $title, handle: $handle, items: $items) { menu { id } userErrors { field message } } }`,
        { title: m.title, handle: m.handle, items });
      if (!userErrors(data.menuCreate, `menu ${m.handle}`)) bump("menus created");
    }
  }
}

// ---------------------------------------------------------------- 6. redirects

async function copyRedirects() {
  console.log("\n== URL redirects");
  const q = `query($after: String) { urlRedirects(first: 250, after: $after) { nodes { id path target } pageInfo { hasNextPage endCursor } } }`;
  const list = await all(src, q, "urlRedirects");
  const have = new Map((await all(dst, q, "urlRedirects")).map((r) => [r.path, r]));
  for (const r of list) {
    const target = r.target.replace(/^https?:\/\/[^/]*myshopify\.com/, "") || "/";
    const ex = have.get(r.path);
    if (ex && ex.target === target) { bump("redirects unchanged"); continue; }
    console.log(`  ${ex ? "~" : "+"} ${r.path} -> ${target}`);
    if (DRY_RUN) { bump(ex ? "redirects to update" : "redirects to create"); continue; }
    if (ex) {
      const data = await dst(`mutation($id: ID!, $r: UrlRedirectInput!) { urlRedirectUpdate(id: $id, urlRedirect: $r) { urlRedirect { id } userErrors { field message } } }`, { id: ex.id, r: { path: r.path, target } });
      if (!userErrors(data.urlRedirectUpdate, `redirect ${r.path}`)) bump("redirects updated");
    } else {
      const data = await dst(`mutation($r: UrlRedirectInput!) { urlRedirectCreate(urlRedirect: $r) { urlRedirect { id } userErrors { field message } } }`, { r: { path: r.path, target } });
      if (!userErrors(data.urlRedirectCreate, `redirect ${r.path}`)) bump("redirects created");
    }
  }
}

// ---------------------------------------------------------------- 7. theme photos

// File names the theme uses as shopify://shop_images/<name>.
async function themePhotoNames() {
  const fs = await import("node:fs");
  const names = new Set();
  for (const dir of ["templates", "sections", "config"]) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      for (const m of fs.readFileSync(`${dir}/${f}`, "utf8").matchAll(/shopify:\/\/shop_images\/([^"\\]+)/g)) names.add(m[1]);
    }
  }
  return [...names].sort();
}

const Q_FILE = `query($q: String!) { files(first: 20, query: $q) { nodes { alt ... on MediaImage { image { url } } } } }`;
const fileName = (url) => decodeURIComponent((url || "").split("?")[0].split("/").pop());

async function findFile(gql, name) {
  const data = await gql(Q_FILE, { q: `filename:"${name}"` });
  return data.files.nodes.find((n) => fileName(n.image?.url) === name) || null;
}

async function copyFiles() {
  console.log("\n== Theme photos");
  const files = [];
  for (const name of await themePhotoNames()) {
    if (await findFile(dst, name)) { bump("photos unchanged"); continue; }
    const from = await findFile(src, name);
    if (!from) { warn(`photo ${name} isn't in the source store's Files`); continue; }
    console.log(`  + ${name}`);
    files.push({ originalSource: from.image.url, filename: name, alt: brand(from.alt) || "", contentType: "IMAGE" });
  }
  if (DRY_RUN) { if (files.length) stats["photos to create"] = files.length; return; }
  for (let i = 0; i < files.length; i += 25) {
    const part = files.slice(i, i + 25);
    const data = await dst(`mutation($files: [FileCreateInput!]!) { fileCreate(files: $files) { files { id } userErrors { field message } } }`, { files: part });
    if (!userErrors(data.fileCreate, "theme photos")) stats["photos created"] = (stats["photos created"] || 0) + part.length;
  }
}

// ---------------------------------------------------------------- reference metafields

async function writeDeferredRefs() {
  if (!deferredRefs.length) return;
  console.log("\n== Reference metafields (product/collection/page/variant links)");
  await ensureProductIds();
  await ensureCollectionAndPageIds();
  const variantCache = new Map(); // product handle -> Map(title -> variant id)
  async function targetVariant(srcGid) {
    const info = srcVariant.get(srcGid);
    if (!info) return null;
    if (!variantCache.has(info.productHandle)) {
      const pid = dstId.Product.get(info.productHandle);
      const vs = pid ? await all(dst, `query($id: ID!, $after: String) { product(id: $id) { variants(first: 250, after: $after) { nodes { id title } pageInfo { hasNextPage endCursor } } } }`, "product.variants", { id: pid }) : [];
      variantCache.set(info.productHandle, new Map(vs.map((v) => [v.title, v.id])));
    }
    return variantCache.get(info.productHandle).get(info.title) || null;
  }
  const mapOne = async (gid) => (gidType(gid) === "ProductVariant" ? targetVariant(gid) : mapId(gid));

  const batch = [];
  for (const d of deferredRefs) {
    let ownerId;
    if (d.ownerType === "variant") {
      const pid = dstId.Product.get(d.handle);
      if (pid && !variantCache.has(d.handle)) {
        const vs = await all(dst, `query($id: ID!, $after: String) { product(id: $id) { variants(first: 250, after: $after) { nodes { id title } pageInfo { hasNextPage endCursor } } } }`, "product.variants", { id: pid });
        variantCache.set(d.handle, new Map(vs.map((v) => [v.title, v.id])));
      }
      ownerId = variantCache.get(d.handle)?.get(d.variantTitle);
    } else {
      ownerId = { product: dstId.Product, collection: dstId.Collection, page: dstId.Page }[d.ownerType].get(d.handle);
    }
    if (!ownerId) continue;
    let value;
    if (d.mf.type.startsWith("list.")) {
      const ids = (await Promise.all(JSON.parse(d.mf.value).map(mapOne))).filter(Boolean);
      value = JSON.stringify(ids);
    } else {
      value = await mapOne(d.mf.value);
    }
    if (!value) { warn(`${d.ownerType} ${d.handle}: ${d.mf.namespace}.${d.mf.key} points at something not in the client store`); continue; }
    batch.push({ ownerId, namespace: d.mf.namespace, key: d.mf.key, type: d.mf.type, value });
  }
  console.log(`  ${batch.length} reference metafields`);
  if (DRY_RUN) return;
  for (let i = 0; i < batch.length; i += 25) {
    const data = await dst(`mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }`, { m: batch.slice(i, i + 25) });
    userErrors(data.metafieldsSet, "reference metafields");
  }
}

// ---------------------------------------------------------------- main

async function main() {
  const sourceStore = normStore(process.env.SOURCE_STORE, "SOURCE_STORE");
  const targetStore = normStore(process.env.TARGET_STORE, "TARGET_STORE");
  if (sourceStore === targetStore) fail("SOURCE_STORE and TARGET_STORE are the same store");
  console.log(`Copying ${sourceStore} -> ${targetStore} (API ${API_VERSION})${DRY_RUN ? "  [DRY RUN: nothing is written]" : ""}`);
  console.log(`Steps: ${STEPS.join(", ")}`);
  const st = await getToken(sourceStore, "SOURCE");
  const tt = await getToken(targetStore, "TARGET");
  if (st.error || tt.error) fail([st.error, tt.error].filter(Boolean).join("\n"));
  src = client(sourceStore, st.token, "source");
  dst = client(targetStore, tt.token, "target");

  if (STEPS.includes("files")) await copyFiles();
  if (STEPS.includes("definitions") || STEPS.includes("collections")) await loadDefinitionMaps();
  if (STEPS.includes("definitions")) await copyDefinitions();
  if (STEPS.includes("products")) await copyProducts();
  if (STEPS.includes("variant-photos")) await linkVariantPhotos();
  if (STEPS.includes("collections")) await copyCollections();
  if (STEPS.includes("pages")) await copyPages();
  if (STEPS.includes("menus")) await copyMenus();
  if (STEPS.includes("redirects")) await copyRedirects();
  await writeDeferredRefs();

  console.log("\n== Summary");
  for (const [k, v] of Object.entries(stats).sort()) console.log(`  ${k}: ${v}`);
  console.log(`  warnings: ${warnings.length}`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const fs = await import("node:fs");
    const lines = [`## Store content copy${DRY_RUN ? " (dry run)" : ""}`, "", `\`${sourceStore}\` → \`${targetStore}\``, "",
      "| What | Count |", "|---|---|", ...Object.entries(stats).sort().map(([k, v]) => `| ${k} | ${v} |`), ""];
    if (warnings.length) lines.push(`### Warnings (${warnings.length})`, "", ...warnings.map((w) => `- ${w}`));
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  }
}

main().catch((e) => { console.error(e.stack || String(e)); process.exit(1); });
