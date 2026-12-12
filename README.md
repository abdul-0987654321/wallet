# Khata Vault — Personal Khata, Loan & WhatsApp Alert App

A luxury dark fintech, mobile-first Personal Khata, Loan/Udhaar, Recurring Bills, Income Log, and Automated WhatsApp Alert web application built with **Node.js + Express**, **Supabase (PostgreSQL)**, **`node-cron`**, and **`@whiskeysockets/baileys`**.

> Currency is formatted in **PKR (`Rs.`)** with tabular numerals, designed specifically for single-ledger personal khata tracking (no multi-wallet clutter or savings progress bars).

---

## Features

- **Top Summary Card**: Live totals for **Total Income Received**, **Total Pending Payables (Loans + Bills)**, **Total Cleared**, and **Upcoming Due Alerts**.
- **Loan & Udhaar Tracker**: Track Person Name, Amount (PKR), Reason, Due Date, optional WhatsApp phone, **one-tap Pending / Cleared toggle**, and color-coded **Overdue / Due Today / Due Soon** badges.
- **Bills & Pending Dues**: Track utility bills & recurring payments (Electricity, Gas, Internet, Rent, etc.) with Due Date, recurrence interval, and **Paid / Unpaid** toggle.
- **Income Source Log**: Log income by category (`Client`, `Salary`, `Repayment`, `Other`), Source Name, Amount (PKR), Date, and notes.
- **Automated & Custom WhatsApp Alerts (Baileys + `node-cron`)**:
  - QR code terminal login (plus live QR display inside the **Alerts** tab) with persistent multi-file auth session (`baileys_auth_info/`).
  - Scheduled due-soon & overdue digests for unpaid loans and bills (with same-day deduplication).
  - **Custom Reminder Scheduler**: Schedule custom WhatsApp messages for a specific date & time or quick preset (`In 2 Hours`, `Tomorrow 9 AM`, `After 3 Days`, `After 7 Days`), persisted in Supabase `custom_reminders` and delivered automatically via `node-cron`.

---

## Repository Structure

```text
wallet/
├── .env.example              # Environment configuration template
├── .gitignore
├── package.json              # Root convenience scripts
├── README.md
├── supabase/
│   └── schema.sql            # PostgreSQL schema for loans, bills, income_sources, custom_reminders
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── app.js            # Express app & API router
│   │   ├── server.js         # Entrypoint (Express + Baileys + node-cron)
│   │   ├── config.js         # Env loader
│   │   ├── db/               # Supabase repository + local JSON preview fallback
│   │   ├── routes/           # /api/summary, /loans, /bills, /income, /reminders, /whatsapp
│   │   ├── services/         # Baileys WhatsApp, node-cron scheduler, summary aggregator
│   │   └── utils/            # Validation helpers
│   └── tests/
│       └── api.test.js       # Automated API & scheduler test suite
└── frontend/
    ├── index.html            # Mobile-first dark fintech SPA shell
    ├── css/styles.css        # Obsidian & champagne gold luxury styling
    └── js/                   # Modular API client, formatters, components, and app controller
```

---

## Setup Guide

### 1. Prerequisites
- **Node.js 20+** (tested on Node 24)
- A **Supabase** project (free tier works great)
- A WhatsApp account to link via QR code

### 2. Clone & Install Dependencies

```bash
git clone https://github.com/abdul-0987654321/wallet.git
cd wallet
npm run install:backend
```

### 3. Configure Supabase Database

1. Open your Supabase Dashboard → **SQL Editor**.
2. Copy the contents of [`supabase/schema.sql`](supabase/schema.sql) and run it.
   This creates the `loans`, `bills`, `income_sources`, and `custom_reminders` tables, indexes, `updated_at` triggers, and RLS protection.
3. Go to **Project Settings → API** and copy your **Project URL** and **Service Role Key**.

### 4. Configure Environment Variables

```bash
cp .env.example .env
```

Edit `.env`:

```env
PORT=3000
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# Your WhatsApp number in international format without '+' (e.g., 923001234567)
WHATSAPP_TARGET_NUMBER=923001234567
WHATSAPP_AUTH_DIR=./baileys_auth_info
WHATSAPP_ENABLED=true

# Cron & Alert Settings
ALERT_DAYS_BEFORE=2
DUE_ALERT_CRON=0 9 * * *
CUSTOM_REMINDER_CRON=* * * * *
TZ=Asia/Karachi
```

> **Note:** If `SUPABASE_URL` is left unconfigured, the server automatically starts in **Local Preview Mode** (persisting to `backend/data/khata-local.json`) so you can explore the UI right away. Once you add your Supabase credentials and restart, it switches to **Supabase (PostgreSQL)**.

### 5. Run the Application & Link WhatsApp

```bash
npm start
```

1. On first launch, a **QR code** prints in your terminal (and is also visible inside the app's **Alerts** tab).
2. Open **WhatsApp on your phone → Linked Devices → Link a Device** and scan the QR code.
3. Session credentials are saved inside `backend/baileys_auth_info/` (gitignored), so future restarts reconnect automatically without rescanning.
4. Open `http://localhost:3000` in your mobile browser or desktop browser!

---

## Running Tests

Run the automated backend API & scheduler test suite:

```bash
npm test
```

---

## Deploying on Render

This repository includes a [`render.yaml`](render.yaml) Blueprint and root `postinstall` script for one-click or manual deployment on **Render**:

1. Push your repository to GitHub (`main` branch).
2. In the **Render Dashboard**, click **New + → Blueprint** (or **Web Service**) and connect `https://github.com/abdul-0987654321/wallet`.
   - **Build Command**: `npm run install:backend` (or `npm install`)
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Set the required environment variables in Render:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `WHATSAPP_TARGET_NUMBER` (e.g. `923001234567`)
   - `TZ=Asia/Karachi`
4. Open your live `https://<your-service>.onrender.com` URL, go to the **Alerts** tab, and scan the **WhatsApp QR code** displayed right inside the UI.
5. **5-Minute Keep-Alive Ping**: Automatically enabled (`KEEP_ALIVE_CRON=*/5 * * * *`), using Render's `RENDER_EXTERNAL_URL` (or `KEEP_ALIVE_URL`) to ping `/api/ping` every 5 minutes. Live ping count, latency, and a manual **Ping Server Now** button are visible in the **Alerts** tab.

> **Persistent WhatsApp Session Tip**: Render's Free tier resets local files on redeploy/sleep, which requires re-scanning the QR code in the **Alerts** tab. On a paid Render plan, attach a **Persistent Disk** mounted at `/var/data` and set `WHATSAPP_AUTH_DIR=/var/data/baileys_auth_info`.

