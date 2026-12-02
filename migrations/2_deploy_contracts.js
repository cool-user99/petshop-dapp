const PetShop = artifacts.require("PetShop");
const fs = require("fs");
const path = require("path");

module.exports = async function (deployer, network, accounts) {
  // accounts[0] = owner (deployer), accounts[1] = default vet for local dev.
  const initialVet = accounts[1] || accounts[0];

  await deployer.deploy(PetShop, initialVet);
  const petShop = await PetShop.deployed();

  // Seed the shop with the 16 demo pets so the front-end has data to show
  // right after migration, without requiring a manual admin step first.
  const petsPath = path.join(__dirname, "..", "src", "pets.json");
  const pets = JSON.parse(fs.readFileSync(petsPath, "utf8"));

  for (const pet of pets) {
    const feeWei = web3.utils.toWei(pet.adoptionFeeEth, "ether");
    await petShop.addPet(pet.name, pet.breed, pet.age, pet.location, pet.image, feeWei, {
      from: accounts[0],
    });
  }

  console.log(`PetShop deployed at ${petShop.address} with ${pets.length} seeded pets (vet: ${initialVet}).`);
};
