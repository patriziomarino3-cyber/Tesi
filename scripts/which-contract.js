// scripts/which-contract.js
require("dotenv").config();
const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");

// estrae il bytecode deployato da un artifact in modo robusto
function getDeployedBytecode(art) {
  // Hardhat 2 può avere: deployedBytecode.object oppure deployedBytecode (string) oppure bytecode.object
  return (
    (art.deployedBytecode && art.deployedBytecode.object) ||
    art.deployedBytecode ||
    (art.bytecode && art.bytecode.object) ||
    art.bytecode ||
    null
  );
}

async function main() {
  const addr = process.env.VERIFY_ADDR;
  if (!addr) throw new Error("VERIFY_ADDR mancante (.env)");

  const provider = new ethers.JsonRpcProvider(process.env.AVALANCHE_FUJI_RPC);
  const code = await provider.getCode(addr);
  if (code === "0x") throw new Error(`Nessun contratto a ${addr} (getCode=0x)`);

  const onchainHash = ethers.keccak256(code);
  console.log("on-chain keccak:", onchainHash);

  const base = path.join(__dirname, "..", "artifacts", "contracts");

  const candidates = [
    ["IdentityRegistry.sol",   "IdentityRegistry"],
    ["PasswordlessAuth.sol",   "PasswordlessAuth"],
  ];

  let matched = false;
  for (const [file, name] of candidates) {
    const p = path.join(base, file, `${name}.json`);
    if (!fs.existsSync(p)) {
      console.log(`(skip) artifact mancante: ${file}/${name}.json`);
      continue;
    }
    const art = JSON.parse(fs.readFileSync(p, "utf8"));
    const deployed = getDeployedBytecode(art);
    if (!deployed) {
      console.log(`(warn) bytecode mancante in artifact per ${name}`);
      continue;
    }
    const localHash = ethers.keccak256("0x" + deployed.replace(/^0x/, ""));
    console.log(`${name} local keccak:`, localHash);
    if (localHash === onchainHash) {
      console.log(`✔ MATCH: ${file}:${name}`);
      matched = true;
    }
  }

  if (!matched) {
    console.log("✖ Nessun match con gli artifact attuali");
  }
}

main().catch(e => (console.error(e), process.exit(1)));
