# SPV Paper Timesheet

Standalone SPV Paper Timesheet web app ready for **GitHub**, **Cloudflare Pages**, and **GitHub Pages**.

## Deploy to Cloudflare Pages (via GitHub)
1. Upload/push all files from this folder to a new GitHub repository.
2. In Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Select your GitHub repository and use these settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Deploy — `public/_redirects` and `functions/api/assistant/parse.ts` are already configured.
5. For the AI Voice & Text Assistant: in Cloudflare Dashboard -> **Workers & Pages** -> your project -> **Settings** -> **Variables and Secrets**, add **`GEMINI_API_KEY`** (Secret), then redeploy.

## Deploy to GitHub Pages
1. Run `npm install` and `npm run build`.
2. Deploy the generated `dist/` folder (relative paths `base: './'` are already enabled in `vite.config.ts`). Note: static GitHub Pages does not run `/functions` server routes for the AI Assistant.

