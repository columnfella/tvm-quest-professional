# Deploying Finance Practice (Professional Edition) on Vercel

It takes about 10 minutes and is free (Vercel Hobby plan + Upstash Redis free tier).
You need the GitHub repo (it can stay private) and a GitHub account to sign in with.

## 1. Create the Vercel project

1. Go to [vercel.com/signup](https://vercel.com/signup) and choose **Continue with GitHub**.
2. Click **Add New… → Project**.
3. Find the `tvm-quest-professional` repository and click **Import**.
   If it isn't listed, click **Adjust GitHub App Permissions** and give Vercel access to that repo.
4. Leave every setting at its default. Vercel detects Next.js automatically:
   - Framework preset: **Next.js**
   - Build command: `next build` · Output: default · Install: `npm install`
5. Click **Deploy** and wait for the build to finish (about 1–2 minutes).

The site now works, **but accounts and progress won't be saved on the server yet**. That needs the database (step 2).

## 2. Add the database (Upstash Redis)

> **Already have the game version (`tvm-quest`) deployed?** You can reuse its database instead of making a new one:
> open the **Storage** tab of your Vercel account (or of the `tvm-quest` project), click the existing Upstash Redis
> database, choose **Connect Project**, pick `tvm-quest-professional`, then redeploy (step 5 below). This edition
> stores everything under keys starting with `pro:`, so the two sites never touch each other's data.

1. In your new project, open the **Storage** tab.
2. Click **Create Database** (or **Browse Marketplace**) and pick **Upstash → Redis**.
3. Choose a name (e.g. `finance-practice`), the region closest to your students (e.g. Frankfurt for Morocco), and the **Free** plan.
4. When asked, **connect it to the `tvm-quest-professional` project** for all environments (Production, Preview, Development).
   This adds the environment variables `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
5. Go to **Deployments**, open the menu (⋯) on the latest deployment and click **Redeploy**.
   Environment variables only apply to new deployments.

## 3. Check it works

Open `https://<your-site>/api/health`. You want to see `"database":"redis"` and `"persistent":true`.
If it says `"file"`, the database isn't connected yet (see below).

1. Open your site's URL (shown on the project page, like `https://tvm-quest-professional-xxxx.vercel.app`).
2. Create a profile with a test name, finish one exercise set, then refresh the page: you should still be signed in,
   and **Your progress** should show the completed set.
3. Open `/api/health` again: `users` should now be at least 1.

If progress disappears after refreshing, or `users` stays at 0, the database isn't connected:
open **Settings → Environment Variables**, check that `KV_REST_API_URL` and `KV_REST_API_TOKEN` exist, then redeploy.
The **Logs** tab will also show `[db] No Upstash Redis env vars found` in that case.

## 4. Share it

- Copy the URL from the project page; that's the link for the email.
- Optional: **Settings → Domains** lets you pick a nicer name such as `finance-practice.vercel.app` (if it's free).

## Updating the site later

Every `git push` to `main` redeploys automatically within a minute or two.

- **Questions:** edit the JSON files in `content/` (see [`content/README.md`](content/README.md)), commit, push.
- **Problems in the content** (bad answer letter, missing choices…) never crash the site: they're skipped and
  listed under **Settings → content warnings** in the app.

## Good to know

- **Nothing expires.** Accounts and progress stay in the database until a user resets their own progress.
- **Accounts are per browser.** There are no passwords: a student's browser keeps a secret token. To use another
  device, open **Account → Use on another device** and scan the QR code or enter the code there. Clearing browser
  data without doing that first means creating a new profile.
- **Costs:** the free tiers are far more than a class needs. You can watch usage in the Upstash dashboard.
- **Local development** needs no database: `npm install && npm run dev` stores data in `.data/db.json`.
