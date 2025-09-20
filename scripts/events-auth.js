// scripts/events-auth.js
require("dotenv").config();
const hre = require("hardhat");

async function queryInChunks(contract, filter, from, to, step = 2000) {
  const out = [];
  for (let start = from; start <= to; start += step) {
    const end = Math.min(start + step - 1, to);
    const logs = await contract.queryFilter(filter, start, end);
    out.push(...logs);
  }
  return out;
}

async function main() {
  const addr = process.env.PASSWORDLESS_AUTH_ADDRESS;
  if (!addr) throw new Error("PASSWORDLESS_AUTH_ADDRESS mancante");
  const auth = await hre.ethers.getContractAt("PasswordlessAuth", addr);

  const latest = await hre.ethers.provider.getBlockNumber();
  const from   = Math.max(0, latest - 1800); // 

  const authLogs = await queryInChunks(auth, auth.filters.Authenticated(), from, latest);
  const revLogs  = await queryInChunks(auth, auth.filters.Revoked(), from, latest);

  console.log(`Blocco latest: ${latest} — scanning da ${from} a ${latest}`);
  console.log("Authenticated:");
  for (const l of authLogs) console.log(l.args.user, l.args.messageHash, l.blockNumber);

  console.log("Revoked:");
  for (const l of revLogs)  console.log(l.args.user, l.blockNumber);
}

main().catch(e => { console.error(e); process.exitCode = 1; });
