// scripts/verify.js
require("dotenv").config();
const hre = require("hardhat");
const { SigningKey } = require("ethers");

async function main() {
  const { IDENTITY_REGISTRY_ADDRESS, PRIVATE_KEY } = process.env;
  if (!IDENTITY_REGISTRY_ADDRESS || !PRIVATE_KEY) throw new Error("Missing envs");

  // sanity check: è davvero un contratto?
  const code = await hre.ethers.provider.getCode(IDENTITY_REGISTRY_ADDRESS);
  if (code === "0x") throw new Error("IDENTITY_REGISTRY_ADDRESS non è un contratto");

  const [signer] = await hre.ethers.getSigners();
  const reg = await hre.ethers.getContractAt("IdentityRegistry", IDENTITY_REGISTRY_ADDRESS);

  // pubkey locale (non compressa senza 0x04)
  const pk = PRIVATE_KEY.startsWith("0x") ? PRIVATE_KEY : `0x${PRIVATE_KEY}`;
  const sk = new SigningKey(pk);
  const uncompressed = sk.publicKey; // "0x04..."
  const local = (uncompressed.startsWith("0x04") ? uncompressed.slice(4) : uncompressed.replace(/^0x/,"")).toLowerCase();

  // lettura on-chain (puoi usare getPublicKey o la mapping publicKeys)
  const me = await signer.getAddress();
  const onchainBytes = await reg.getPublicKey(me);
  const onchain = Buffer.from(onchainBytes).toString("hex").toLowerCase();

  console.log("Local   :", local);
  console.log("On-chain:", onchain);
  console.log(local === onchain ? " Match" : " Mismatch");
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
