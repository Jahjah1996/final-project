# TradeConnect

TradeConnect is a TaskRabbit-style marketplace MVP with:

- Customers posting jobs and managing them through the lifecycle
- Taskers browsing jobs, applying, and getting hired
- Tool listings for rent or sale
- Inbox-style messaging between users
- An optional Gemini-powered chatbot

## Repo Layout

```text
tradeconnect/
|-- backend/                Express + MySQL API
|-- frontend/
|   `-- tradeconnect-ui/    Angular app
`-- README.md
```

## Prerequisites

- Node.js 18 or newer
- MySQL 8.0 or newer

## Backend Setup

From [backend](/c:/myprojects/tradeconnect/backend):

```bash
npm install
copy .env.example .env
```

Update `backend/.env` as needed:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=tradeconnect
JWT_SECRET=replace_me_with_a_long_random_string
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=models/gemini-2.5-flash
```

Create the database:

```sql
CREATE DATABASE IF NOT EXISTS tradeconnect;
```

Run schema + seed scripts:

```bash
npm run setup
```

Start the API:

```bash
npm start
```

For local development with auto-reload:

```bash
npm run dev
```

The backend listens on `http://localhost:3000` by default.

## Frontend Setup

From [frontend/tradeconnect-ui](/c:/myprojects/tradeconnect/frontend/tradeconnect-ui):

```bash
npm install
npm start
```

The Angular app runs on `http://localhost:4200` and expects the API at `http://localhost:3000/api`.

## Deployment

For production deployment:
1. **Frontend:** Build the Angular application using `ng build --configuration production`. The resulting bundle (in `dist/`) is configured to use a relative API path (`/api`), meaning it expects the backend to be served on the same domain (or routed via a reverse proxy).
2. **Backend:** Deploy the Node.js API and ensure all variables from `.env.example` are configured in your production environment (e.g., standard platform environment variables). You may need to serve the Angular static files from Express or configure a proxy on Vercel/Render.

## Local Demo Data

After `npm run setup`, these demo accounts are available:

- Customer: `customer@demo.local` / `password123`
- Tasker: `tasker@demo.local` / `password123`

## Helpful Backend Scripts

From [backend/package.json](/c:/myprojects/tradeconnect/backend/package.json):

- `npm start` starts the API
- `npm run dev` starts the API in watch mode
- `npm run migrate:core` creates core tables
- `npm run seed:core` seeds the core demo data
- `npm run migrate:taskers` creates tasker-related tables
- `npm run seed:taskers` seeds tasker-related demo data
- `npm run migrate:phase2` applies job assignment changes
- `npm run seed:phase2` seeds phase 2 demo data
- `npm run setup` runs the full local setup sequence

## API Notes

- Auth uses JWT bearer tokens
- The frontend sends the token through an HTTP interceptor
- Gemini chat is optional and only works when `GEMINI_API_KEY` is set
- Changing `JWT_SECRET` invalidates existing login tokens
