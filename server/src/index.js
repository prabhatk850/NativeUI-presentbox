// PresentBox API: Express + Firebase Admin (verifies ID tokens) + MongoDB (profiles, roles, addresses, carts, orders,
// inventory).
//   cd server && npm install && npm run dev        (settings in server/.env, see .env.example)
// Everyone signs up as a customer. Make the first admin in mongosh, then use PATCH /api/users/:uid/role:
//   db.users.updateOne({ email: 'you@example.com' }, { $set: { role: 'admin' } })
import dns from 'node:dns';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
import { createCatalog } from './catalog.js';
import { createRazorpay } from './razorpay.js';

const { FIREBASE_PROJECT_ID, MONGODB_URI, PORT = 4000, CORS_ORIGINS = '', RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = process.env;
const { CONTENTFUL_SPACE_ID, CONTENTFUL_ENVIRONMENT, CONTENTFUL_DELIVERY_TOKEN } = process.env;
if (!FIREBASE_PROJECT_ID || !MONGODB_URI) throw new Error('Set FIREBASE_PROJECT_ID and MONGODB_URI in server/.env (see .env.example)');
// Node on some Windows setups asks 127.0.0.1 for DNS, which refuses the SRV lookup a mongodb+srv:// URI needs
if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(','));

// verifyIdToken only needs the project id: it checks tokens against Google's public keys, no service account.
// ponytail: add a service account (credential: cert(...)) once the server must create users or set claims.
initializeApp({ projectId: FIREBASE_PROJECT_ID });
const db = (await new MongoClient(MONGODB_URI).connect()).db(); // database = the path in MONGODB_URI
await db.collection('orders').createIndex({ uid: 1, createdAt: -1 }); // a user's order history, newest first
await db.collection('orders').createIndex({ razorpayOrderId: 1 }, { sparse: true }); // the webhook finds orders by it
await db.collection('orders').createIndex({ status: 1, createdAt: 1 }); // releaseAbandoned

const app = createApp({
  verifyToken: (token) => getAuth().verifyIdToken(token),
  users: db.collection('users'),
  orders: db.collection('orders'),
  inventory: db.collection('inventory'),
  getProduct: createCatalog({ spaceId: CONTENTFUL_SPACE_ID, environment: CONTENTFUL_ENVIRONMENT, token: CONTENTFUL_DELIVERY_TOKEN }),
  razorpay: createRazorpay({ keyId: RAZORPAY_KEY_ID, keySecret: RAZORPAY_KEY_SECRET, webhookSecret: RAZORPAY_WEBHOOK_SECRET }),
  corsOrigins: CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
});
app.listen(PORT, (err) => {
  if (err) throw err; // Express 5 passes listen errors here, e.g. EADDRINUSE when another app holds the port
  console.log(`PresentBox API on http://localhost:${PORT}`);
});

// online checkouts left open give their stock back (app.js, releaseAbandoned)
setInterval(() => app.locals.releaseAbandoned().catch((e) => console.error('Releasing abandoned checkouts failed:', e)), 5 * 60_000);
