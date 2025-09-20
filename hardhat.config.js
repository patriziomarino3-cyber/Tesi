const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-verify");

const { AVALANCHE_FUJI_RPC, PRIVATE_KEY, SNOWTRACE_API_KEY } = process.env;

module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: { enabled: false, runs: 200 },  // <- come il tuo deploy
      evmVersion: "paris",
      metadata: { bytecodeHash: "none" }
    },
  },
  networks: {
    fuji: {
      url: AVALANCHE_FUJI_RPC,
      accounts: [PRIVATE_KEY.startsWith("0x") ? PRIVATE_KEY : `0x${PRIVATE_KEY}`],
      chainId: 43113,
    },
  },
  etherscan: {
    apiKey: { avalancheFujiTestnet: SNOWTRACE_API_KEY || "snowtrace" },
    customChains: [
      {
        network: "avalancheFujiTestnet",
        chainId: 43113,
        urls: {
          apiURL: "https://api.routescan.io/v2/network/testnet/evm/43113/etherscan",
          browserURL: "https://testnet.snowtrace.io",
        },
      },
    ],
  },
};
