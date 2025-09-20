// scripts/deploy-auth.js
require("dotenv").config();
const hre = require("hardhat");

async function main() {
  const Factory = await hre.ethers.getContractFactory("PasswordlessAuth");
  const auth = await Factory.deploy();
  await auth.waitForDeployment();
  const addr = await auth.getAddress();
  console.log("PasswordlessAuth deployed at:", addr);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
