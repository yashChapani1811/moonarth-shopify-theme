# Development and production setup

This repo drives two Shopify stores from two branches. Nobody transfers store ownership.

| Branch | Connected to | Who uses it |
|---|---|---|
| `dev` | A theme on **Yash's** development store | Yash builds and tests here |
| `main` | The **live theme on the client's** store, via GitHub Actions | Production. Only updated by a release |

`dev` uses Shopify's GitHub connection, which syncs both ways.
`main` is deployed one way: the GitHub Actions workflow pushes it to the client's
live theme. The client's own editor changes stay in their store and are not
written back to GitHub.

## One-time setup

### 1. Yash's development store
1. Online Store > Themes. The theme that is connected to `main` today keeps
   syncing with `main`, so disconnect it or leave it unpublished.
2. Add theme > Connect from GitHub > `moonarth-shopify-theme` > branch **`dev`**.
3. Publish that theme on the development store (or just preview it).

### 2. Client's production store (GitHub Actions, no GitHub needed by the client)
The client store does not connect to GitHub. Instead, the workflow
`.github/workflows/deploy-client.yml` pushes `main` to the client's live theme
with Shopify CLI on every push to `main`.

1. The client installs Shopify's **Theme Access** app on their store
   (Settings > Apps > Shopify App Store > "Theme Access"), then in the app
   clicks **Create password** and enters Yash's email. Yash gets an email with
   the password (it starts with `shptka_`). The link in it works once.
2. In GitHub: repo **Settings > Secrets and variables > Actions > New repository secret**:
   - `SHOPIFY_CLIENT_STORE` = `yweaax-md.myshopify.com`
   - `SHOPIFY_CLIENT_THEME_PASSWORD` = the Theme Access password
3. First install: in GitHub, **Actions > Deploy theme to client store > Run workflow**,
   tick **full_sync** and leave **theme_id** blank. This creates a new unpublished
   theme called "Moonarth Jewellery" in the client store. Preview it, then publish it.
   Don't push into a copy of another theme (Horizon, Dawn): its saved settings
   clash with this theme's settings and leave a mix of both themes' files.
4. From then on, every push to `main` updates the client's live theme. The
   workflow skips `config/settings_data.json` and `templates/*.json`, so the
   client's theme editor changes are never overwritten.

If the secrets are missing, the workflow skips the deploy with a warning instead of failing.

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
4. **Home** of the app > **Install app** > pick the store `yweaax-md` > Install.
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
| `SHOPIFY_CLIENT_STORE` | already set for the theme deploy (`yweaax-md.myshopify.com`) |
| `SHOPIFY_CLIENT_API_CLIENT_ID` | client store app's Client ID |
| `SHOPIFY_CLIENT_API_CLIENT_SECRET` | client store app's Secret |

**d. Run it**
1. GitHub > **Actions > Copy store content to client store > Run workflow**.
   Leave **dry_run** ticked the first time. The run's summary page lists what
   it would create or update, plus any warnings.
2. Run it again with **dry_run** unticked to copy for real. Use **only** to run
   one part, for example `pages,menus`.

What it copies, and what it doesn't:
- Products with options, variants, prices, SKUs, weights, images, SEO, template
  and metafields. Active products are published to the Online Store channel.
  Stock levels are not copied (made to order). Images are only re-sent when the
  image count changes, so edit images in the client store after the first copy.
- Collections (smart rules or manual product lists), image, SEO and metafields.
- Pages with their template (`page.faq` etc.), menus (links re-pointed at the
  client store's collections, pages and products), redirects.
- Not copied: metaobjects and metafields that point at them (including Shopify's
  category metafields like Color), files that aren't product or collection
  images, blogs, markets, currencies, payments, shipping, policies, apps. Set
  these up in the client admin.

Page and collection handles must match the ones on the dev store, because the
theme links to them (for example `/pages/faq`, `/collections/engagement-rings`).
The script keeps the handles, so this holds as long as you don't rename them.

## Releasing a new version

```bash
git checkout dev && git pull
# test on the dev store

git checkout main
git merge dev           # 2. release
git push origin main    # GitHub Actions deploys to the client's live theme (~2-3 min)
git tag v1.x.x && git push origin --tags
```

Or on GitHub: open a pull request from `dev` into `main`, review the diff,
and merge it. A merged PR also gives a release history.

### Release checklist
- [ ] Tested on the dev store: home, collection with filters, product page
      options, cart, mobile
- [ ] New page templates (`templates/*.json`) are skipped by the deploy. If a release
      adds one, create it in the client store's theme editor, or run the workflow
      by hand with **full_sync** on an unpublished copy first
- [ ] New sections or settings have defaults, so nothing on the live site
      breaks before the client fills them in
- [ ] Merged into `main`, the Actions run is green, live site checked, release tagged

### Rolling back
Revert the release commit on `main` (`git revert -m 1 <merge-commit>` and push);
the workflow redeploys the old code. Or in the client's Online Store > Themes publish
the backup copy.
Before a big release, duplicate the live theme in the client store as a backup.

## Rules
- Never commit directly to `main`. Everything goes through `dev`.
- Don't connect any theme to `main` through Shopify's GitHub connection. The workflow deploys it.
- Never commit the Theme Access password or the app Client secrets. They live only in repo secrets.
- The client edits content in their theme editor and admin. Yash edits code on `dev`.
