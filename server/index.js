// server/index.js
import "dotenv/config";
import express from "express";
import cors from "cors";
import { ethers } from "ethers";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// -------------------- CONFIG --------------------
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// ⬇️ AGGIUNTO: domini reali del frontend
const ALLOWED_ORIGINS = [
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  "https://www.ecommercefacile.it",
  "https://ecommercefacile.it"
];

const SESSION_SECRET = process.env.SESSION_SECRET || "dev-secret-change-me";

// DB path (default punta alla cartella Frontend del repo)
const DEFAULT_DB = path.resolve(__dirname, "../Frontend/students.json");
const DB_PATH = process.env.STUDENTS_JSON_PATH
  ? path.resolve(process.env.STUDENTS_JSON_PATH)
  : DEFAULT_DB;

console.log("[DB] using students.json path:", DB_PATH);

// -------------------- RPC & Registry --------------------
const RPC = process.env.AVALANCHE_FUJI_RPC;
if (!RPC) throw new Error("Missing AVALANCHE_FUJI_RPC in .env");
if (!process.env.IDENTITY_REGISTRY_ADDRESS) throw new Error("Missing IDENTITY_REGISTRY_ADDRESS in .env");

const REGISTRY_ADDR = ethers.getAddress(String(process.env.IDENTITY_REGISTRY_ADDRESS).trim());
const REGISTRY_ABI = ["function publicKeys(address) view returns (bytes)"];
const provider = new ethers.JsonRpcProvider(RPC);
const registry = new ethers.Contract(REGISTRY_ADDR, REGISTRY_ABI, provider);

// In-memory store for challenge
const store = new Map();

// -------------------- MIDDLEWARE --------------------
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    return cb(new Error("CORS not allowed for origin: " + origin), false);
  },
  credentials: true
}));
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  next();
});
app.use(express.json());

// -------------------- DB HELPERS --------------------
function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_PATH, "utf8")) || {}; }
  catch { return {}; }
}
function saveDB(db) {
  const dir = path.dirname(DB_PATH);
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  const tmp = DB_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH);
}
const normKid = (h) => (String(h || "").toLowerCase());

// matricola base (string)
const MATRICOLA_BASE = "0322109";

// auto-allocazione matricola: trova max numerico e +1
function allocateMatricola() {
  const db = loadDB();
  let max = 0;
  for (const v of Object.values(db)) {
    if (!v || !v.matricola) continue;
    const m = String(v.matricola).replace(/\D/g, "");
    if (!m) continue;
    const n = Number(m);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  const start = Number(MATRICOLA_BASE);
  if (max < start) max = start - 1;
  const next = max + 1;
  return String(next).padStart(MATRICOLA_BASE.length, "0");
}

// upsert by kid
function upsertStudent({ kid, address }) {
  const key = normKid(kid);
  if (!/^0x[0-9a-f]{64}$/.test(key)) return null; // kid = keccak256(pubkey) => 32 bytes hex
  const now = new Date().toISOString();
  const db = loadDB();
  const cur = db[key] || {};
  db[key] = {
    nome:      cur.nome      || "Studente",
    cognome:   cur.cognome   || "Anonimo",
    matricola: cur.matricola || null, // null = not assigned yet
    corso:     cur.corso     || "—",
    email:     cur.email     || "",
    civico:    cur.civico    || "",
    residenza: cur.residenza || "",
    verified:  cur.verified  || false,
    address:   address || cur.address || "",
    createdAt: cur.createdAt || now,
    updatedAt: now
  };
  saveDB(db);
  return db[key];
}

// -------------------- SESSION HELPERS --------------------
const IS_PROD = process.env.NODE_ENV === "production" || process.env.FORCE_SECURE === "1";

function sign(data) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(data).digest("hex");
}
function createSessionCookie(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = sign(payload);
  const value = `${payload}.${sig}`;
  // ⬇️ MODIFICA: cookie cross-site (www → api) richiede SameSite=None; Secure in produzione
  const attrs = [
    `sid=${value}`,
    "Path=/",
    "HttpOnly",
    IS_PROD ? "SameSite=None" : "SameSite=Lax",
    IS_PROD ? "Secure" : ""
  ].filter(Boolean).join("; ");
  return attrs;
}
function readSessionCookie(req) {
  const raw = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith("sid="));
  if (!raw) return null;
  const value = raw.split("=")[1] || "";
  const [payload, sig] = value.split(".");
  if (!payload || !sig || sign(payload) !== sig) return null;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); }
  catch { return null; }
}

// -------------------- ROUTES --------------------
// ⬇️ AGGIUNTO: health su "/"
app.get("/", (_, res) => res.send("OK"));

app.get("/health", (_, res) => res.json({ ok: true }));

// CHALLENGE
app.post("/challenge", async (req, res) => {
  try {
    const { address } = req.body || {};
    if (!address) return res.status(400).json({ ok: false, error: "Missing address" });

    const addr = ethers.getAddress(address);
    const net = await provider.getNetwork();
    const chainId = Number(net.chainId);

    const nonce = ethers.hexlify(ethers.randomBytes(16));
    const expires = Date.now() + 60_000;

    const challenge = `Login to YOUR-APP
Address: ${addr}
Nonce: ${nonce}
ChainId: ${chainId}
Expires: ${expires}`;

    store.set(addr, { challenge, expires, chainId });
    return res.json({ ok: true, challenge });
  } catch (e) {
    console.error("CHALLENGE ERROR:", e);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

// VERIFY: recover address, read pubkey on-chain, compute kid, upsert (lazy)
app.post("/verify", async (req, res) => {
  try {
    const { address, signature } = req.body || {};
    if (!address || !signature) return res.status(400).json({ ok: false, error: "Missing params" });

    const addr = ethers.getAddress(address);

    const entry = store.get(addr);
    if (!entry) return res.status(400).json({ ok: false, error: "Challenge not found" });
    if (Date.now() > entry.expires) {
      store.delete(addr);
      return res.status(400).json({ ok: false, error: "Challenge expired" });
    }

    const recovered = ethers.verifyMessage(entry.challenge, signature);
    if (ethers.getAddress(recovered) !== addr) {
      return res.status(401).json({ ok: false, error: "Bad signature" });
    }

    // read pubkey on-chain (bytes)
    const pkHex = await registry.publicKeys(addr);
    if (!pkHex || pkHex === "0x") {
      return res.status(401).json({ ok: false, error: "No pubkey on-chain" });
    }
    const hexLen = pkHex.length - 2;
    if (hexLen !== 128) return res.status(401).json({ ok: false, error: `Invalid pubkey length (${hexLen/2} bytes)` });

    // verify pubkey corresponds to address
    const pubkey04 = "0x04" + pkHex.slice(2);
    const fromPk = ethers.computeAddress(pubkey04);
    if (ethers.getAddress(fromPk) !== addr) {
      return res.status(401).json({ ok: false, error: "On-chain pubkey mismatch" });
    }

    // compute kid and upsert
    const kid = ethers.keccak256(pkHex);
    upsertStudent({ kid, address: addr });

    // clear challenge, set session cookie
    store.delete(addr);
    res.setHeader("Set-Cookie", createSessionCookie({ addr, kid }));

    return res.json({ ok: true });
  } catch (e) {
    console.error("VERIFY ERROR:", e);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

app.get("/me", async (req, res) => {
  try {
    const sess = readSessionCookie(req);
    if (!sess || !sess.addr || !sess.kid) return res.status(401).json({ ok: false, error: "No session" });

    const addr = ethers.getAddress(sess.addr);

    const pkHex = await registry.publicKeys(addr);
    if (!pkHex || pkHex === "0x") return res.status(401).json({ ok: false, error: "No pubkey on-chain" });

    const currentKid = ethers.keccak256(pkHex);
    if (currentKid.toLowerCase() !== sess.kid.toLowerCase()) {
      upsertStudent({ kid: currentKid, address: addr });
      res.setHeader("Set-Cookie", createSessionCookie({ addr, kid: currentKid }));
      sess.kid = currentKid;
    }

    const db = loadDB();
    const record = db[normKid(currentKid)];
    const isNew = !record || !record.matricola;
    const data = record || upsertStudent({ kid: currentKid, address: addr });

    return res.json({ ok: true, addr, kid: currentKid, isNew, data });
  } catch (e) {
    console.error("ME ERROR:", e);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

app.get("/profile", (req, res) => {
  try {
    const sess = readSessionCookie(req);
    if (!sess || !sess.kid) return res.status(401).json({ ok: false, error: "No session" });
    const db = loadDB();
    const rec = db[normKid(sess.kid)];
    const isNew = !rec || !rec.matricola;
    return res.json({ ok: true, data: rec || null, isNew });
  } catch (e) {
    console.error("PROFILE GET ERROR:", e);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

app.put("/profile", (req, res) => {
  try {
    const sess = readSessionCookie(req);
    if (!sess || !sess.kid || !sess.addr) return res.status(401).json({ ok: false, error: "No session" });

    const db = loadDB();
    const key = normKid(sess.kid);
    const cur = db[key] || upsertStudent({ kid: key, address: sess.addr });

    const allowed = ["nome", "cognome", "email", "civico", "residenza", "corso", "anno", "piano"];
    for (const k of allowed) {
      if (typeof req.body?.[k] === "string") cur[k] = req.body[k].trim();
    }

    if (!cur.matricola) cur.matricola = allocateMatricola();

    cur.updatedAt = new Date().toISOString();
    db[key] = cur;
    saveDB(db);

    return res.json({ ok: true, data: cur });
  } catch (e) {
    console.error("PROFILE PUT ERROR:", e);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

app.post("/registry-sync", async (req, res) => {
  try {
    const address = (req.body?.address || "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ ok: false, error: "Bad address" });
    const addr = ethers.getAddress(address);
    const pkHex = await registry.publicKeys(addr);
    if (!pkHex || pkHex === "0x") return res.status(404).json({ ok: false, error: "No pubkey on-chain" });
    const kid = ethers.keccak256(pkHex);
    upsertStudent({ kid, address: addr });
    return res.json({ ok: true, address: addr, kid });
  } catch (e) {
    console.error("REGISTRY-SYNC ERROR:", e);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

// -------------------- START --------------------
app.listen(PORT, () => {
  console.log(`Auth server on http://127.0.0.1:${PORT}`);
  console.log(`Reading registry ${REGISTRY_ADDR} on ${RPC}`);
});
