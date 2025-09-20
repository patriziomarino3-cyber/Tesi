// scripts/hh-verify.js
require("dotenv").config();
const { ethers } = require("ethers");

function sanitize(addr) {
  const cleaned = String(addr || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .trim();

  // deve essere 0x + 40 hex
  if (!/^0x[0-9a-fA-F]{40}$/.test(cleaned)) {
    throw new Error(`Formato non valido dopo sanitize: "${cleaned}" (len=${cleaned.length})`);
  }

  // forza lowercase => ethers calcola il checksum corretto
  return ethers.getAddress(cleaned.toLowerCase());
}

async function main() {
  const raw = (process.env.VERIFY_ADDR || "").toString();
  console.log("RAW      :", JSON.stringify(raw), "len=", raw.length);

  const addr = sanitize(raw);
  console.log("SANITIZED:", addr);

  // sanity: c’è codice a quell’indirizzo?
  const provider = new ethers.JsonRpcProvider(process.env.AVALANCHE_FUJI_RPC);
  const code = await provider.getCode(addr);
  if (code === "0x") {
    throw new Error(`Nessun contratto a ${addr} (getCode=0x). Sei sicuro dell'indirizzo e della rete?`);
  }
  console.log("Bytecode :", code.slice(0, 12) + "... OK");

  await hre.run("verify:verify", {
    address: addr,
    // se hai più contratti compilati con lo stesso nome, specifica il fully qualified:
    contract: "contracts/IdentityRegistry.sol:IdentityRegistry",
    constructorArguments: [],
  });

  console.log("✅ Verifica inviata");
}

main().catch((e) => {
  console.error("❌", e.message || e);
  process.exitCode = 1;
});
