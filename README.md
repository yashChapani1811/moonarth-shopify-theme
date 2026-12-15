# Moonarth Jewellery Shopify theme

Based on Shopify's Dawn theme, styled for Moonarth Jewellery (wine #2A070C, cream #DDC8B3, ivory, Cormorant Garamond + Jost).

Two branches, two stores:

- `dev`: connected to the development store, where new work is built and tested.
- `main`: production. Each push deploys to the client's live theme through GitHub Actions (`.github/workflows/deploy-client.yml`). Updated only by merging `dev` into it.

See [RELEASE.md](RELEASE.md) for the setup on both stores and the release checklist.

Custom home page sections live in `sections/mn-*.liquid`, brand styles in `assets/moonarth.css`.
