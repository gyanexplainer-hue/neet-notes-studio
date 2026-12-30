NEET Notes Studio — Netlify deployment

1) Extract this ZIP.
2) In Netlify, choose Add new site > Deploy manually.
3) Drag the extracted project folder into the deploy area, OR use Netlify Drop.
   For a Git-based deployment, push this folder to GitHub and import the repository.
4) Build settings:
   Build command: npm run build
   Publish directory: dist
5) Netlify runs npm install automatically for a Git deployment. For a manual drag-and-drop
   deployment, first run `npm install` then `npm run build`, and drag the generated `dist`
   folder to Netlify.

Run locally:
   npm install
   npm run dev

Important:
- Login/signup in the supplied React source is only a frontend placeholder. It does not
  create real accounts or securely authenticate users. Connect Supabase or Firebase Auth
  before using real login.
- PDF.js and jsPDF are loaded from CDN by the original app, so a network connection is
  required for PDF import/export features.
