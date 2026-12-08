# SPV Paper Timesheet

Standalone, passcode-protected SPV Paper Timesheet web app ready for **GitHub**, **Cloudflare Pages**, and **GitHub Pages**.

## Passcode Lock
- Default passcode: **`12369`**
- You can re-lock anytime via the **Lock** button in the header or inside **Tools -> Sheet**.
- To change the passcode later, edit `PAPER_APP_PASSCODE` in `src/paper-timesheet/PaperAppLockModal.tsx`.

## Deploy to Cloudflare Pages (via GitHub)
1. Upload/push all files from this folder to a new GitHub repository.
2. In Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Select your GitHub repository and use these settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Deploy — `public/_redirects` is already configured.

## Deploy to GitHub Pages
1. Run `npm install` and `npm run build`.
2. Deploy the generated `dist/` folder (relative paths `base: './'` are already enabled in `vite.config.ts`).
