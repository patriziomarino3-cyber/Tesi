// scripts/cli.js
require("dotenv").config();

async function main() {
  const hre = require("hardhat");
  const {
    ethers,
    ethers: {
      getBytes,
      Signature,
      hashMessage,
      recoverAddress,
      keccak256,
      toUtf8Bytes,
      SigningKey,
    },
  } = require("ethers");
  const { Buffer } = require("buffer");

  // --------- arg parsing super-leggero ----------
  const argv = process.argv.slice(2);
  const cmd = (argv[0] || "").toLowerCase();
  function arg(name, defVal) {
    const i = argv.findIndex((a) => a === `--${name}`);
    const j = argv.findIndex((a) => a.startsWith(`--${name}=`));
    if (i >= 0) return argv[i + 1] ?? defVal;
    if (j >= 0) return argv[j].split("=")[1];
    return defVal;
  }
  function flag(name) {
    return argv.includes(`--${name}`);
  }

  // --------- helpers ----------
  async function getAuth() {
    const addr = process.env.PASSWORDLESS_AUTH_ADDRESS;
    if (!addr) throw new Error("PASSWORDLESS_AUTH_ADDRESS mancante in .env");
    const code = await hre.ethers.provider.getCode(addr);
    if (code === "0x") throw new Error("PASSWORDLESS_AUTH_ADDRESS non è un contratto");
    return await hre.ethers.getContractAt("PasswordlessAuth", addr);
  }

  async function getRegistry() {
    const addr = process.env.IDENTITY_REGISTRY_ADDRESS;
    if (!addr) throw new Error("IDENTITY_REGISTRY_ADDRESS mancante in .env");
    const code = await hre.ethers.provider.getCode(addr);
    if (code === "0x") throw new Error("IDENTITY_REGISTRY_ADDRESS non è un contratto");
    return await hre.ethers.getContractAt("IdentityRegistry", addr);
  }

  async function getSigner(indexStr) {
    const idx = Number(indexStr ?? "0") | 0;
    const list = await hre.ethers.getSigners();
    if (idx < 0 || idx >= list.length) throw new Error(`Signer index fuori range: ${idx}`);
    return list[idx];
  }

  // --------- comandi ----------
  if (cmd === "help" || cmd === "" || cmd === "--help") {
    console.log(`
Uso:
  npx hardhat run scripts/cli.js --network fuji -- <comando> [opzioni]

Comandi principali:
  status                  Mostra lo stato auth dell'account (--from)
  auth                    Firma e autentica (message personal_sign su bytes32)
  auth-bad                Prove negative (--tamper / --corrupt / --signer / --sender)
  revoke                  Revoca lo stato per l'account (--from)
  events                  Stampa eventi Authenticated/Revoked (ultimi N blocchi)
  register                Registra la pubkey su IdentityRegistry

Opzioni comuni:
  --from <i>              Indice dell'account per default (invio tx) [0]
  --message "<testo>"     Messaggio da cui ricavare l'hash ["Login attempt"]

auth-bad opzioni:
  --tamper                Passa un hash diverso da quello firmato (Signature invalid / Signer != msg.sender)
  --corrupt               Corrompe la firma (flip di 1 bit in r) → Invalid signature
  --signer <i>            Firma con signer i
  --sender <i>            Invia la tx con sender j (default = --signer)

events opzioni:
  --range <blocchi>       Finestra blocchi da scandire (default 1800)

register:
  usa PRIVATE_KEY da .env per derivare la pubkey (64 byte) e salvarla per msg.sender.

Esempi:
  npx hardhat run scripts/cli.js --network fuji -- status
  npx hardhat run scripts/cli.js --network fuji -- auth --message "Login attempt"
  npx hardhat run scripts/cli.js --network fuji -- auth-bad --tamper
  npx hardhat run scripts/cli.js --network fuji -- auth-bad --signer 0 --sender 1
  npx hardhat run scripts/cli.js --network fuji -- revoke
  npx hardhat run scripts/cli.js --network fuji -- events --range 1500
  npx hardhat run scripts/cli.js --network fuji -- register
`);
    return;
  }

  if (cmd === "status") {
    const auth = await getAuth();
    const from = await getSigner(arg("from", "0"));
    const ok = await auth.checkStatus(from.address);
    console.log("Address:", from.address);
    console.log("Authenticated:", ok);
    return;
  }

  if (cmd === "auth" || cmd === "auth-bad") {
    const auth = await getAuth();
    const signerIdx = arg("signer", arg("from", "0"));
    const senderIdx = arg("sender", signerIdx);
    const user = await getSigner(signerIdx);
    const sender = await getSigner(senderIdx);
    const tamper = flag("tamper") || cmd === "auth-bad" && !flag("corrupt"); // se non specifichi nulla su auth-bad → tamper
    const corrupt = flag("corrupt");
    const message = arg("message", "Login attempt");

    console.log("Contract:", await auth.getAddress());
    console.log("Signer (firma):", user.address);
    console.log("Sender (tx)   :", sender.address);
    console.log("Message       :", message);

    const before = await auth.checkStatus(sender.address);
    console.log("Stato iniziale:", before);

    const messageHash = await auth.getMessageHash(message); // bytes32
    let signed = await user.signMessage(getBytes(messageHash)); // personal_sign sui 32 byte

    // check off-chain
    const digest = hashMessage(getBytes(messageHash));
    const rec = recoverAddress(digest, signed);
    console.log("Recovered off-chain:", rec);

    const sig = Signature.from(signed);
    let hashForContract = messageHash;

    if (tamper) {
      hashForContract = keccak256(toUtf8Bytes("i am not the same hash"));
      console.log("Tampering: using WRONG messageHash:", hashForContract);
    }
    if (corrupt) {
      const rBad = ("0x" + (BigInt(sig.r) ^ 1n).toString(16)).padStart(66, "0");
      signed = Signature.from({ r: rBad, s: sig.s, v: sig.v }).serialized;
      console.log("Signature corrupted");
    }
    const s2 = Signature.from(signed);

    const tx = await auth.connect(sender).authenticate(hashForContract, s2.v, s2.r, s2.s);
    await tx.wait();
    console.log("Autenticato!");

    const mid = await auth.checkStatus(sender.address);
    console.log("Stato dopo auth:", mid);
    return;
  }

  if (cmd === "revoke") {
    const auth = await getAuth();
    const from = await getSigner(arg("from", "0"));
    const tx = await auth.connect(from).revoke();
    await tx.wait();
    console.log("Revocato per:", from.address);
    const ok = await auth.checkStatus(from.address);
    console.log("Stato finale:", ok);
    return;
  }

  if (cmd === "events") {
    const auth = await getAuth();
    const latest = await hre.ethers.provider.getBlockNumber();
    const range = Number(arg("range", "1800"));
    const fromBlk = Math.max(0, latest - range);
    const step = 2000;

    async function queryChunks(filter) {
      const out = [];
      for (let start = fromBlk; start <= latest; start += step) {
        const end = Math.min(start + step - 1, latest);
        const logs = await auth.queryFilter(filter, start, end);
        out.push(...logs);
      }
      return out;
    }

    console.log(`Blocco latest: ${latest} — scanning da ${fromBlk} a ${latest}`);
    const authLogs = await queryChunks(auth.filters.Authenticated());
    const revLogs = await queryChunks(auth.filters.Revoked());

    console.log("Authenticated:");
    for (const l of authLogs) console.log(l.args.user, l.args.messageHash, l.blockNumber);

    console.log("Revoked:");
    for (const l of revLogs) console.log(l.args.user, l.blockNumber);
    return;
  }

  if (cmd === "register") {
    const reg = await getRegistry();
    const from = await getSigner(arg("from", "0"));

    const pk = process.env.PRIVATE_KEY || "";
    if (!pk) throw new Error("PRIVATE_KEY mancante in .env (serve per derivare la pubkey)");
    const sk = new SigningKey(pk.startsWith("0x") ? pk : `0x${pk}`);
    const pub = sk.publicKey; // 0x04 + 64 byte
    const stripped = pub.startsWith("0x04") ? pub.slice(4) : pub.replace(/^0x/,"");
    const pubBytes = Buffer.from(stripped, "hex");
    const tx = await reg.connect(from).registerPublicKey(pubBytes);
    await tx.wait();

    console.log("Chiave pubblica registrata per:", from.address);
    return;
  }

  throw new Error(`Comando sconosciuto: ${cmd} (usa "help")`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
