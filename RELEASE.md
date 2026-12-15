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
Only theme code syncs. Move these once, then the client store owns them:
- Products: Products > Export (CSV) on the dev store, Import on the client store.
  `moonarth-rings-50-import.csv` and the image zip can be imported directly.
- Collections, pages (About, FAQ, Ring Size Guide, Shipping & Returns,
  Lab-grown Diamonds, Moissanite, Custom Design) and their template assignments.
- Navigation menus (main menu, footer menus).
- Metafield definitions, markets and currencies, payments, shipping, apps.
  Matrixify can copy most of this in one go if manual work gets too long.

Page and collection handles must match the ones on the dev store, because the
theme links to them (for example `/pages/faq`, `/collections/engagement-rings`).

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
- Never commit the Theme Access password. It lives only in the repo secret.
- The client edits content in their theme editor and admin. Yash edits code on `dev`.
