// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import "truffle/Assert.sol";
import "truffle/DeployedAddresses.sol";
import "../contracts/PetShop.sol";

/// @title TestAdoption
/// @notice Solidity-level sanity checks on the state produced by the
///         deployment migration (seeded pets, owner/vet wiring).
/// @dev Payable flows (adopt with a real ETH value, revert-on-insufficient-
///      funds, etc.) are exercised in the JavaScript/Mocha suite
///      (test/petshop.test.js) instead, since funding a Solidity test
///      contract with ETH to call a payable function is brittle across
///      Truffle versions. This file focuses on what is reachable without
///      sending value.
contract TestAdoption {
    PetShop petShop = PetShop(DeployedAddresses.PetShop());

    function testMigrationSeededSixteenPets() public {
        uint256 count = petShop.getPetCount();
        Assert.equal(count, 16, "Migration should have seeded exactly 16 pets");
    }

    function testFirstPetHasExpectedName() public {
        PetShop.Pet memory pet = petShop.getPet(0);
        Assert.equal(pet.name, "Sparky", "Pet #0 should be named Sparky");
    }

    function testFirstPetStartsAvailable() public {
        PetShop.Pet memory pet = petShop.getPet(0);
        Assert.equal(uint256(pet.status), 0, "Pet #0 should start as Available (0)");
    }

    function testGetAdoptersLengthMatchesPetCount() public {
        address[] memory adopters = petShop.getAdopters();
        Assert.equal(adopters.length, petShop.getPetCount(), "getAdopters() length should match pet count");
    }

    function testOwnerIsSet() public {
        Assert.notEqual(petShop.owner(), address(0), "Owner should not be the zero address");
    }

    function testVetIsSet() public {
        Assert.notEqual(petShop.vet(), address(0), "Vet should not be the zero address after migration");
    }
}
