// scripts/deploy-identity.js
require("dotenv").config();
async function main() {
  const Factory = await hre.ethers.getContractFactory("IdentityRegistry");
  const c = await Factory.deploy();
  await c.waitForDeployment();
  const addr = await c.getAddress();
  console.log("IdentityRegistry deployed at:", addr);
}
main().catch(e => (console.error(e), process.exit(1)));
