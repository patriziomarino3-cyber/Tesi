
require("dotenv").config();

async function main() {
  const hre = require("hardhat");
  const {
    getBytes,
    hashMessage,
    recoverAddress,
    Signature,
    keccak256,
    toUtf8Bytes,
  } = require("ethers");

  const [user] = await hre.ethers.getSigners();
  const addr = process.env.PASSWORDLESS_AUTH_ADDRESS;
  if (!addr) throw new Error("Missing PASSWORDLESS_AUTH_ADDRESS in .env");

  const code = await hre.ethers.provider.getCode(addr);
  if (code === "0x") throw new Error("PASSWORDLESS_AUTH_ADDRESS is not a contract");

  const auth = await hre.ethers.getContractAt("PasswordlessAuth", addr);

  console.log("Using PasswordlessAuth at:", addr);
  console.log("Caller:", user.address);

  const before = await auth.checkStatus(user.address);
  console.log("Stato iniziale:", before);

  // Messaggio configurabile
  const message = process.env.AUTH_MESSAGE ?? "Login attempt";

  // Hash dal contratto (bytes32)
  const messageHash = await auth.getMessageHash(message);

  // --- test negativo opzionale: passa un hash sbagliato on-chain ---
  const tamper = process.env.TAMPER_HASH === "1";
  const wrongHash = keccak256(toUtf8Bytes("i am not the same hash"));
  if (tamper) console.log("Tampering: using WRONG messageHash =", wrongHash);

  // Firma ESATTAMENTE i 32 byte (personal_sign)
  const signed = await user.signMessage(getBytes(messageHash));

  // Verifica OFF-CHAIN (deve ricostruire il caller)
  const digest = hashMessage(getBytes(messageHash));
  const recovered = recoverAddress(digest, signed);
  console.log("Recovered off-chain:", recovered);

  if (recovered.toLowerCase() !== user.address.toLowerCase()) {
    throw new Error("La firma non ricostruisce l'indirizzo off-chain");
  }

  const sig = Signature.from(signed); // { r, s, v }
  const hashForContract = tamper ? wrongHash : messageHash;

  const tx1 = await auth.authenticate(hashForContract, sig.v, sig.r, sig.s);
  await tx1.wait();
  console.log("Autenticato!");

  const mid = await auth.checkStatus(user.address);
  console.log("Stato dopo auth:", mid);

  const tx2 = await auth.revoke();
  await tx2.wait();
  console.log("Revocato!");

  const fin = await auth.checkStatus(user.address);
  console.log("Stato finale:", fin);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
