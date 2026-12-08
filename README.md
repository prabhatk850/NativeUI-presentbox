# PresentBox (React Native)

React Native port of the `presentbox-ui` web app. One codebase runs on Android, iOS and web. Content comes from Contentful; accounts, carts, orders and stock come from the PresentBox API in `server/` (Express, MongoDB Atlas, Firebase Auth).

| Command | What it does |
|---|---|
| `npm start` | Metro bundler for the native apps |
| `npm run android` / `npm run ios` | Build and run on a device or emulator (iOS needs a Mac: `cd ios && bundle exec pod install` first) |
| `cd android && .\gradlew.bat :app:assembleRelease` | Release APK to share (see [Android release APK](#android-release-apk)) |
| `npm run web` / `npm run build:web` | Web via Vite + react-native-web (output in `dist-web/`) |
| `npm run storybook` | Component stories in the browser |
| `npm test` / `npm run lint` / `npm run typecheck` | Jest + React Native Testing Library, ESLint, TypeScript |
| `npm run cms:seed` | Create the Contentful content model and upload the current content (see below) |
| `cd server && npm run dev` / `npm test` | Run the API locally with auto-restart / run its tests (see [Backend](#backend-server)) |

Where things live:

| Folder | What's in it |
|---|---|
| `src/app` | `App.tsx` (navigator) and `navigation.ts` (routes, URL linking) |
| `src/cms` | Contentful: `client.ts` (Delivery API over `fetch`), `index.ts` (getters that map entries to app shapes), `config.json` (space ID, environment, locale) |
| `src/sections` | Page blocks editors arrange in Contentful, and the registry that maps each Contentful section type to its component |
| `src/components` | The UI library: `atoms`, `molecules`, `organisms`, `templates`, each with its test and stories. `index.ts` exports them all |
| `src/screens` | `Page` (renders any route's Contentful page) and the screen blocks it can place (cart, catalog, help, …), each with its test and stories. `ProductDetail` is the sheet every product entry opens in; `Checkout` and `Inventory` (admins only) have routes of their own |
| `src/store` | Client state (Zustand): signed-in user, cart, wishlist, chosen address, recent searches. Saved on the device per account; a signed-in account's cart and wishlist also sync to the server |
| `src/queries` | Server state (TanStack Query): CMS content and account data (profile, addresses, orders, stock) |
| `src/api` | The PresentBox API client, one function per endpoint. Jest and Storybook swap it for the in-memory fake in `src/mocks/api.ts` |
| `src/services` | Firebase sign-in (`authService.ts`), cart sync, Razorpay checkout (`razorpay.ts` for Android/iOS, `razorpay.web.ts` for web) |
| `src/config` | Firebase app setup |
| `src/mocks` | JSON fixtures and the fake API. The app runs on them when no Contentful token is set; tests, Storybook and `cms:seed` use them too |
| `src/theme` | Colors (primary = footer red), fonts, breakpoints in `index.ts`. `icons.ts` lists every icon the app uses; add new icons there so native bundles stay small |
| `src/utils` | Price, filter and search helpers |
| `src/assets` | Fonts (linked with `npx react-native-asset`; file names match their PostScript names) and the hero video |
| `server/` | The PresentBox API: `app.js` (routes), `index.js` (startup: Firebase Admin, MongoDB), `catalog.js` (prices from Contentful), `razorpay.js` |

## Environment (`.env`)

Copy `.env.example` to `.env` (git-ignored). `.env.example` explains where each value comes from.

| Key | What it's for |
|---|---|
| `CONTENTFUL_DELIVERY_TOKEN` | Read-only Contentful token. Empty: the app runs on `src/mocks` |
| `CONTENTFUL_MANAGEMENT_TOKEN` | Only for `npm run cms:seed`. Never bundled, never commit it |
| `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID` | Firebase web config. Required |
| `API_URL` | The PresentBox API, e.g. `https://presentbox-drf1.onrender.com` or `http://localhost:4000` |
| `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID` | Google sign-in in the native apps (see [Google sign-in](#google-sign-in)) |

Everything except the management token is built into the app bundle at build time, so these values are public. After changing one, restart Metro with `npm start -- --reset-cache`, or restart Vite. Android release builds rebuild the bundle when `.env` changes.

## Contentful

Space `phud3kz30g4d` drives the whole app: header menu, footer, the product catalog, and every screen. Each route renders the Contentful **page** whose slug is its URL path (`home` for `/`, `products`, `payment-methods`, …), block by block in the order editors set:

- content blocks: hero video, category cards, reviews, features, Help Center, About, Careers
- **App screen** blocks place a built-in screen (products, occasions, cart, profile, orders, payment methods); their data comes from the catalog and the shopper's account, which stays out of Contentful

The product sheet (`/products/:id`) is a template filled by each product entry.

First-time setup:

1. Copy `.env.example` to `.env`.
2. In Contentful, create a CMA token (Settings → CMA tokens) and put it in `CONTENTFUL_MANAGEMENT_TOKEN`.
   The token must be authorized for the organization: Account settings → CMA tokens → **Authorize** next to the organization, or the API answers `OrganizationAccessGrantRequired`.
3. Run `npm run cms:seed`. It creates the content types and uploads everything in `src/mocks` (all pages, in the app's order) as published entries. Run it once: it overwrites entries that have the same IDs. To update only the content types later, run `npm run cms:seed -- --content-model-only`.
4. Create a Delivery API key (Settings → API keys) and put its access token in `CONTENTFUL_DELIVERY_TOKEN`.
5. Restart Metro or Vite. The app now reads Contentful; delete the token to go back to the mocks.

Content is cached in memory for the app session, so editors' changes show after an app restart.

Adding a page block (for example a banner):

1. Add a content type to `scripts/contentful/model.js` and add its id to `SECTION_TYPES`.
2. Add its shape to the `Section` type and a mapper to `SECTIONS` in `src/cms/index.ts`.
3. Write the component and register it in `BLOCKS` in `src/sections/index.tsx`, using components from `src/components`.
4. Add a mock block to `src/mocks/pages.json` and a builder to `SECTIONS` in `scripts/contentful/seed.js`. `src/cms/cms.test.ts` checks the model, the seed and the mapper agree.
5. Run `npm run cms:seed -- --content-model-only` to create the new type in Contentful.

The app skips block types it has no component for, so publishing a new block can't break older app versions.

## Backend (`server/`)

The API keeps profiles and roles, addresses, carts, orders, stock and saved payment methods in MongoDB. Account requests carry the user's Firebase ID token, and the server takes the user from that token. Only stock is readable without signing in.

**Run it locally:**

1. Copy `server/.env.example` to `server/.env` and fill it in. Set `MONGODB_URI` to the Atlas connection string.
2. `cd server && npm install && npm run dev`
3. In the app's `.env`, set `API_URL=http://localhost:4000`, or whatever `PORT` you set. On an Android emulator or device, also run `adb reverse tcp:4000 tcp:4000`.

**Admins:** everyone signs up as a customer. Make the first admin in mongosh:

```js
db.users.updateOne({ email: 'you@example.com' }, { $set: { role: 'admin' } })
```

After that, an admin can promote others with `PATCH /api/users/:uid/role`. Admins see **Inventory** in their profile (`/inventory`), where they set stock.

**MongoDB Atlas IP access list:** this is the project's only IP restriction. Atlas refuses connections from IP addresses that aren't on Security → Network Access → IP Access List. If the server crashes on start with `MongoServerSelectionError … SSL alert number 80`, add the current IP there. While the API is down, the app can't load the profile, so admin-only screens disappear and saving fails.

**Hosting on Render:** the API runs at `https://presentbox-drf1.onrender.com`. Opening it should show `{"service":"PresentBox API","status":"ok"}`.

| Render setting | Value |
|---|---|
| Root Directory | `server` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/` |
| Environment | Everything in `server/.env` **except** `PORT` (Render sets it) and `DNS_SERVERS` (a Windows-only workaround) |

- **Atlas must allow `0.0.0.0/0`.** Render has no fixed outbound IP on the free plan.
- **The free plan sleeps after about 15 minutes idle.** The first request after that takes up to a minute.
- **Web origins need `CORS_ORIGINS`.** A web app that calls the API must have its origin listed there. The native apps don't need it.

## Payments

PresentBox Cash and cash on delivery always work. Online payments (UPI, cards, wallets, Pay Later) go through Razorpay's checkout and appear only when the server has `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Test keys (`rzp_test_…`) take test payments only.

- **Web:** Razorpay's Checkout.js (`src/services/razorpay.web.ts`).
- **Android and iOS:** `react-native-razorpay` (`src/services/razorpay.ts`). On iOS, `Info.plist` lists the UPI apps Razorpay can open (Google Pay, PhonePe, Paytm).
- **Webhook:** so that payments the app never reported still count (e.g. a UPI request approved after the checkout closed), add a webhook in the Razorpay Dashboard. URL: `https://<api host>/api/webhooks/razorpay`. Event: `order.paid`. Secret: the value of `RAZORPAY_WEBHOOK_SECRET`.

Card details go to Razorpay only; the server never sees them, and cards are never saved.

## Google sign-in

"Continue with Google" is hidden on a platform until its setup below is done.

- **Web:** Firebase's popup. Enable the Google provider in Firebase → Authentication → Sign-in method.
- **Android:**
  1. Add an Android app in Firebase (Project settings → Your apps) with package name `com.myfirstapp`.
  2. Add the SHA-1 of the key that signs the APK. `cd android && .\gradlew.bat :app:signingReport` prints it.
  3. Set `GOOGLE_WEB_CLIENT_ID` to the Web client ID from Firebase → Authentication → Sign-in method → Google → Web SDK configuration.
- **iOS:**
  1. Add an iOS app in Firebase.
  2. Set `GOOGLE_IOS_CLIENT_ID` to `CLIENT_ID` from its `GoogleService-Info.plist`.
  3. Add its `REVERSED_CLIENT_ID` as a URL scheme in `ios/MyFirstApp/Info.plist` (URL types). Without the URL scheme, iOS crashes when Google sign-in starts.

If Android sign-in fails with a developer error, the SHA-1 or the client ID doesn't match the Firebase project.

## Android release APK

```powershell
cd android
.\gradlew.bat :app:assembleRelease
```

The APK lands in `android/app/build/outputs/apk/release/app-release.apk` (all four CPU architectures, about 80 MB).

- **Build `:app:assembleRelease`, not bare `assembleRelease`.** The bare task also builds every library module, and that fails on Gradle 9.
- **`API_URL` must be `https://`.** Release builds block plain `http://`, and `localhost` on a phone is the phone itself.
- **It's signed with the debug key** (`android/app/debug.keystore`). That's fine for sharing the APK, but the Play Store needs your own upload key. Register that key's SHA-1 in Firebase as well, or Google sign-in stops working.

## Docker

The `Dockerfile` builds the web app and serves it with nginx on port 80. `APP_ENV` (`dev`, `qa` or `main`, default `main`) picks the environment:

```sh
docker build --build-arg APP_ENV=qa --secret id=contentful_token,env=CONTENTFUL_DELIVERY_TOKEN -t presentbox:qa .
docker run -p 8080:80 presentbox:qa
```

`.env` is kept out of the image. The Firebase config and `API_URL` come from a committed `.env.<APP_ENV>` file (e.g. `.env.qa`). Without one, the image has no sign-in and no backend.

Every push to `dev`, `qa` or `main` runs `.github/workflows/docker.yml`. It builds that branch's image only and pushes it to Docker Hub as `:dev`, `:qa` or `:latest` (main). The comment at the top of the workflow lists the secrets and variables it needs.

## Native setup

Complete React Native's [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide first. For iOS, run `bundle install` once to get CocoaPods. Then run `cd ios && bundle exec pod install` after cloning and whenever native dependencies change, such as `@react-native-google-signin/google-signin` or `react-native-razorpay`. If something doesn't build, see React Native's [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.
