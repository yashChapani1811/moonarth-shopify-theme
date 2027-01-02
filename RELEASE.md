# Development and production setup

This repo drives two Shopify stores from two branches. Nobody transfers store ownership.

| Branch | Connected to | Who uses it |
|---|---|---|
| `dev` | A theme on **Yash's** development store | Yash builds and tests here |
| `main` | The **live theme on the client's** store, via Shopify's GitHub connection | Production. Only updated by a release |

Both branches use Shopify's GitHub connection, which syncs both ways: a push
updates the theme, and an edit in that store's theme editor is committed back to
the branch.

## One-time setup

### 1. Yash's development store
1. Online Store > Themes. The theme that is connected to `main` today keeps
   syncing with `main`, so disconnect it or leave it unpublished.
2. Add theme > Connect from GitHub > `moonarth-shopify-theme` > branch **`dev`**.
3. Publish that theme on the development store (or just preview it).

### 2. Client's production store (Shopify's GitHub connection, free)
The client store connects its theme to `main` with Shopify's own GitHub
integration. It needs no GitHub Actions minutes, and the client needs no GitHub
account: Yash connects it in the browser profile signed in as the store owner.

1. Open the client store (fxv1x3-uj) in that profile.
2. Online Store > Themes > Add theme > **Connect from GitHub**. Sign in with
   Yash's GitHub, allow the Shopify app access to `moonarth-shopify-theme`.
3. Pick repo `moonarth-shopify-theme`, branch **`main`**. A new theme is created.
4. Copy anything the client already changed in the editor of the old theme,
   preview the new theme, then **Publish** it. Delete the old theme afterwards.

From then on a push to `main` updates the client's live theme in a minute or
two, and every edit the client makes in the theme editor is committed back to
`main` by Shopify.

The old GitHub Actions workflow (`.github/workflows/deploy-client.yml`) is
disabled. Re-enable it in the Actions tab only if the Shopify connection is
dropped.

**New settings and their values in one release:** Shopify can read a JSON file
before the section file that adds its new settings, and then it drops those
values (this hid the 7th and 8th footer links on the dev store). If that
happens, push a small change to the JSON file (for example
`sections/footer-group.json`) once the release has synced.

### 3. Content that does not travel with the theme
Only theme code syncs. Products, collections, pages, menus, URL redirects and
metafield definitions are copied by a second workflow,
`.github/workflows/copy-content-to-client.yml`, which runs
`scripts/copy-store-content.mjs`. It matches everything by handle, so you can
run it again any time: it updates what is already there and never deletes
anything in the client store.

Shopify no longer lets stores create "legacy" custom apps with a fixed
`shpat_` token. Each store makes a small app in its **Dev Dashboard** instead,
and the script swaps that app's Client ID and Secret for a 24-hour token on
every run. The app has to be created from the same store it reads or writes,
so each store makes its own.

**a. App on the client store (the client does this, about 5 minutes)**
1. Shopify admin > **Settings > Apps > Develop apps** (opens the Dev Dashboard;
   if it lists old apps, click **Build apps in Dev Dashboard**).
2. **Create app** > "Start from Dev Dashboard" > name it `Moonarth content sync` > Create.
3. In the new version, under **Access > Scopes**, add:
   `write_products, write_content, write_online_store_pages, write_online_store_navigation, write_publications, write_files, write_inventory`
   (write scopes include read). Click **Release**.
4. **Home** of the app > **Install app** > pick the store `fxv1x3-uj` > Install.
5. **Settings** of the app: copy the **Client ID** and **Secret**, and send both
   to Yash privately (not by email in plain text if avoidable). Or add Yash as a
   staff member with the **App developer** role, and Yash copies them.

**b. App on Yash's dev store (same steps, read only)**
Same as above on the dev store, with these scopes:
`read_products, read_content, read_online_store_pages, read_online_store_navigation, read_publications, read_files`

**c. Repo secrets** (GitHub repo > Settings > Secrets and variables > Actions > New repository secret)

| Secret | Value |
|---|---|
| `SHOPIFY_DEV_STORE` | the dev store's `xxxx.myshopify.com` |
| `SHOPIFY_DEV_API_CLIENT_ID` | dev store app's Client ID |
| `SHOPIFY_DEV_API_CLIENT_SECRET` | dev store app's Secret |
| `SHOPIFY_CLIENT_STORE` | already set for the theme deploy (`fxv1x3-uj.myshopify.com`) |
| `SHOPIFY_CLIENT_API_CLIENT_ID` | client store app's Client ID |
| `SHOPIFY_CLIENT_API_CLIENT_SECRET` | client store app's Secret |

**d. Run it**
1. GitHub > **Actions > Copy store content to client store > Run workflow**.
   Leave **dry_run** ticked the first time. The run's summary page lists what
   it would create or update, plus any warnings.
2. Run it again with **dry_run** unticked to copy for real. Use **only** to run
   one part, for example `pages,menus`. **new_pages_only** stays ticked unless
   you want to overwrite the client's existing pages with the dev versions.

What it copies, and what it doesn't:
- Theme photos: every image the theme's JSON files use from the dev store's
  Files, under the same file name. Photos already in the client store are kept.
- The workflow drops the `moonarth-` prefix from product handles and writes
  Dazzluxe instead of Moonarth in vendor, SEO and image alt text.
- If Engagement Rings holds no products on the dev store, the copy gives it a rule that holds
  every product of type "Engagement Ring".
- Products with options, variants, prices, SKUs, weights, images, SEO, template
  and metafields. Active products are published to the Online Store channel.
  Stock levels are not copied (made to order). Images are only re-sent when the
  image count changes, so edit images in the client store after the first copy.
- Collections (smart rules or manual product lists), image, SEO and metafields.
- Pages with their template (`page.faq` etc.), menus (links re-pointed at the
  client store's collections, pages and products), redirects.
- Not copied: metaobjects and metafields that point at them (including Shopify's
  category metafields like Color), other files, blogs, markets, currencies, payments, shipping, policies, apps. Set
  these up in the client admin.

Page and collection handles must match the ones on the dev store, because the
theme links to them (for example `/pages/faq`, `/collections/engagement-rings`).
The script keeps the handles, so this holds as long as you don't rename them.

## Product addresses differ between the stores
Client store products have no `moonarth-` prefix in their handle (for example
`oval-pave-engagement-ring`), while the dev store still uses
`moonarth-oval-pave-engagement-ring`. So `templates/index.json` lists different
featured rings on `main` and `dev`. Keep each branch's own list when merging.

## Releasing a new version

```bash
git checkout main && git pull
git checkout dev && git pull
git merge main          # 1. bring in the client's theme editor changes first
# keep the client's version of config/settings_data.json and templates/*.json
# unless this release is meant to change them; test on the dev store
git push origin dev

git checkout main
git merge dev           # 2. release
git push origin main    # client's live theme updates in ~1-2 minutes
git tag v1.x.x && git push origin --tags
```

Or on GitHub: open a pull request from `dev` into `main`, review the diff,
and merge it. A merged PR also gives a release history.

### Release checklist
- [ ] Tested on the dev store: home, collection with filters, product page
      options, cart, mobile
- [ ] `main` merged into `dev` first, so the client's editor changes are kept
- [ ] Diff checked for `config/settings_data.json` and `templates/*.json`:
      everything in `main` goes live, including these files
- [ ] New sections or settings have defaults, so nothing on the live site
      breaks before the client fills them in
- [ ] Merged into `main`, live site checked, release tagged

### Rolling back
Revert the release commit on `main` (`git revert -m 1 <merge-commit>` and push);
Shopify syncs the old code back. Or in the client's Online Store > Themes publish
the backup copy.
Before a big release, duplicate the live theme in the client store as a backup.

## Rules
- Never commit directly to `main`. Everything goes through `dev`.
- Only the client store's theme is connected to `main`.
- Never commit the Theme Access password or the app Client secrets. They live only in repo secrets.
- The client edits content in their theme editor and admin. Yash edits code on `dev`.
