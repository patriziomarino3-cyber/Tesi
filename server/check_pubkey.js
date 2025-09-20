import 'dotenv/config';
import { ethers } from 'ethers';

const RPC = process.env.AVALANCHE_FUJI_RPC || "https://api.avax-test.network/ext/bc/C/rpc";
const REG = process.env.IDENTITY_REGISTRY_ADDRESS || "0xdDf07A86a5d1116960cC25Bf62b014E81f75Ee9B";

const REGISTRY_ABI = ["function publicKeys(address) view returns (bytes)"];

const provider = new ethers.JsonRpcProvider(RPC);
const reg = new ethers.Contract(REG, REGISTRY_ABI, provider);

async function main(){
  const addr = "0xC984F9Ad9D169A949B53fA0DA755bADbEF9843Df"; // metti l'address che vuoi controllare
  const pk = await reg.publicKeys(addr);
  console.log("hex :", pk);
  console.log("size:", pk && pk !== "0x" ? (pk.length - 2)/2 : 0, "bytes");
}
main().catch(console.error);
