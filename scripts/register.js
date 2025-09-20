require("dotenv").config();
const hre = require("hardhat");
const { SigningKey } = require("ethers");
const { Buffer } = require("buffer");

async function main() {
  const addr = process.env.IDENTITY_REGISTRY_ADDRESS;            //
  if (!addr) throw new Error("Missing IDENTITY_REGISTRY_ADDRESS");
  const code = await hre.ethers.provider.getCode(addr);
  if (code === "0x") throw new Error("IDENTITY_REGISTRY_ADDRESS is not a contract");
  console.log("Using IdentityRegistry at:", addr);               // 

  const contract = await hre.ethers.getContractAt("IdentityRegistry", addr);

  const pk = process.env.PRIVATE_KEY.startsWith("0x")
    ? process.env.PRIVATE_KEY
    : `0x${process.env.PRIVATE_KEY}`;
  const sk = new SigningKey(pk);
  const pubKeyHex = sk.publicKey; // "0x04..."
  const stripped = pubKeyHex.startsWith("0x04")
    ? pubKeyHex.slice(4)
    : pubKeyHex.replace(/^0x/, "");
  const pubKeyBytes = Buffer.from(stripped, "hex");

  const tx = await contract.registerPublicKey(pubKeyBytes);
  await tx.wait();
  const [signer] = await hre.ethers.getSigners();
  console.log("Chiave pubblica registrata per:", await signer.getAddress());
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
