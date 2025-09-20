// scripts/deploy-and-verify.js
require("dotenv").config();
const fs = require("fs");

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const { ethers, run, network } = hre;
  console.log("Network:", network.name);

  // 1) Deploy
  const Factory = await ethers.getContractFactory("IdentityRegistry");
  const c = await Factory.deploy();
  await c.waitForDeployment();
  const addr = await c.getAddress();
  console.log("Deployed IdentityRegistry at:", addr);

  // 2) Scrivi .contract-address per il frontend
  fs.writeFileSync(".contract-address", addr.trim());
  // se servi i file dal sottofolder "Frontend", salva anche lì:
  try { fs.writeFileSync("Frontend/.contract-address", addr.trim()); } catch {}

  console.log("Wrote .contract-address");

  // 3) Attendi l'indicizzazione dell'explorer
  console.log("Waiting for explorer indexing…");
  await sleep(15000);

  // 4) Verify con retry
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await run("verify:verify", {
        address: addr,
        contract: "contracts/IdentityRegistry.sol:IdentityRegistry",
        constructorArguments: [],
      });
      console.log("✅ Verified on Snowtrace");
      break;
    } catch (e) {
      const msg = e.message || String(e);
      if (/Already Verified/i.test(msg)) { console.log("Already verified."); break; }
      console.warn(`Verify attempt ${attempt} failed:`, msg);
      if (attempt < 3) { console.log("Retry in 10s…"); await sleep(10000); }
      else throw e;
    }
  }

  const link = `https://testnet.snowtrace.io/address/${addr}#code`;
  console.log("Snowtrace:", link);
}

main().catch((e) => { console.error(e); process.exit(1); });

