# Development and production setup

This repo drives two Shopify stores from two branches. Nobody transfers store ownership.

| Branch | Connected to | Who uses it |
|---|---|---|
| `dev` | A theme on **Yash's** development store | Yash builds and tests here |
| `main` | The **live theme on the client's** store | Production. Only updated by a release |

Shopify syncs each connected theme with its branch in both directions:
a push to the branch updates the theme within a minute or two, and an edit in
that store's theme editor is committed back to the branch.

## One-time setup

### 1. Yash's development store
1. Online Store > Themes. The theme that is connected to `main` today keeps
   syncing with `main`, so disconnect it or leave it unpublished.
2. Add theme > Connect from GitHub > `moonarth-shopify-theme` > branch **`dev`**.
3. Publish that theme on the development store (or just preview it).

### 2. Client's production store
1. The client creates their own store on a paid Shopify plan.
2. In their admin, Settings > Users > Collaborators: they allow collaborator
   requests. Yash sends a request from the Shopify Partners dashboard
   (Stores > Add store > Collaborator account) with the permissions
   "Themes", "Products", "Pages", "Navigation", "Settings" and "Apps".
3. In the client store, Online Store > Themes > Add theme > Connect from
   GitHub > `moonarth-shopify-theme` > branch **`main`**. The person connecting
   needs access to this GitHub repo (Yash does it as a collaborator).
4. Publish that theme.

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
git checkout main && git pull
git checkout dev && git pull
git merge main          # 1. bring in the client's theme editor changes first
# fix any conflicts, test on the dev store
git push origin dev

git checkout main
git merge dev           # 2. release
git push origin main    # client's live theme updates in ~1-2 minutes
git tag v1.x.x && git push origin --tags
```

Or on GitHub: open a pull request from `dev` into `main`, review the diff,
and merge it. A merged PR also gives a release history.

### Release checklist
- [ ] `main` merged into `dev` first, so the client's editor changes are kept
- [ ] Tested on the dev store: home, collection with filters, product page
      options, cart, mobile
- [ ] Diff checked for `config/settings_data.json` and `templates/*.json`:
      these hold the client's text, images and section order. Keep the
      client's version unless the release means to change them
- [ ] New sections or settings have defaults, so nothing on the live site
      breaks before the client fills them in
- [ ] Merged into `main`, live site checked, release tagged

### Rolling back
Revert the release commit on `main` (`git revert -m 1 <merge-commit>` and push),
or in the client's Online Store > Themes publish the previous theme copy.
Before a big release, duplicate the live theme in the client store as a backup.

## Rules
- Never commit directly to `main`. Everything goes through `dev`.
- Don't connect a second theme to `main` or `dev`. One theme per branch.
- The client edits content in their theme editor and admin. Yash edits code on `dev`.
