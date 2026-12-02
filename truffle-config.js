/**
 * Truffle configuration for the PetShop DApp.
 * Local development targets Ganache on 127.0.0.1:7545 (network id 5777).
 */

module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",
      port: 7545,
      network_id: "*", // match any network id (Ganache GUI default is 5777)
    },
  },

  mocha: {
    // timeout: 100000
  },

  compilers: {
    solc: {
      version: "0.8.21",
      settings: {
        optimizer: {
          enabled: true,
          runs: 200,
        },
      },
    },
  },
};
