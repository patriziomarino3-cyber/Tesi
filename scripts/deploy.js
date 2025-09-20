// scripts/deploy.js (esempio)
const fs = require("fs");
async function main() {
  const factory = await hre.ethers.getContractFactory("IdentityRegistry");
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  const addr = await contract.getAddress();
  console.log("Deployed at:", addr);
  fs.writeFileSync(".contract-address", addr); // salvalo
}
main().catch(console.error);



