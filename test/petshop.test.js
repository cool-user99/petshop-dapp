const PetShop = artifacts.require("PetShop");

const { toWei } = web3.utils;

contract("PetShop", (accounts) => {
  const [owner, vet, adopter, other] = accounts;
  const FEE = toWei("0.05", "ether");

  let petShop;

  beforeEach(async () => {
    petShop = await PetShop.new(vet, { from: owner });
    await petShop.addPet("Sparky", "Border Collie", 2, "Enclosure 1", "images/pet-01.svg", FEE, {
      from: owner,
    });
  });

  // ---------------------------------------------------------------------
  // Actor 1: Owner
  // ---------------------------------------------------------------------
  describe("addPet (owner)", () => {
    it("lets the owner add a pet and emits PetAdded", async () => {
      const tx = await petShop.addPet("Fiona", "Tabby Cat", 1, "Enclosure 3", "images/pet-03.svg", FEE, {
        from: owner,
      });
      assert.equal(tx.logs[0].event, "PetAdded");
      assert.equal(tx.logs[0].args.petId.toNumber(), 1);
      assert.equal(await petShop.getPetCount(), 2);
    });

    it("reverts when a non-owner tries to add a pet", async () => {
      try {
        await petShop.addPet("Fiona", "Tabby Cat", 1, "Enclosure 3", "images/pet-03.svg", FEE, {
          from: other,
        });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "PetShop: caller is not the owner");
      }
    });

    it("reverts once 16 pets are listed", async () => {
      for (let i = 0; i < 15; i++) {
        await petShop.addPet(`Pet${i}`, "Breed", 1, "Loc", "img", FEE, { from: owner });
      }
      assert.equal(await petShop.getPetCount(), 16);

      try {
        await petShop.addPet("Overflow", "Breed", 1, "Loc", "img", FEE, { from: owner });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "pet shop is full");
      }
    });
  });

  describe("removePet (owner)", () => {
    it("lets the owner remove an available pet", async () => {
      const tx = await petShop.removePet(0, { from: owner });
      assert.equal(tx.logs[0].event, "PetRemoved");
      assert.equal(await petShop.activePetCount(), 0);
    });

    it("reverts if the pet is already pending adoption", async () => {
      await petShop.adopt(0, { from: adopter, value: FEE });
      try {
        await petShop.removePet(0, { from: owner });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "cannot remove a pet");
      }
    });
  });

  describe("confirmAdoption (owner)", () => {
    it("confirms a pending adoption and emits AdoptionConfirmed", async () => {
      await petShop.adopt(0, { from: adopter, value: FEE });
      const tx = await petShop.confirmAdoption(0, { from: owner });

      assert.equal(tx.logs[0].event, "AdoptionConfirmed");
      assert.equal(tx.logs[0].args.adopter, adopter);

      const pet = await petShop.getPet(0);
      assert.equal(Number(pet.status), 2); // Adopted
    });

    it("reverts if there is no pending adoption to confirm", async () => {
      try {
        await petShop.confirmAdoption(0, { from: owner });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "not pending confirmation");
      }
    });

    it("reverts when called by a non-owner", async () => {
      await petShop.adopt(0, { from: adopter, value: FEE });
      try {
        await petShop.confirmAdoption(0, { from: adopter });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "PetShop: caller is not the owner");
      }
    });
  });

  describe("withdraw (owner)", () => {
    it("transfers the contract balance to the owner", async () => {
      await petShop.adopt(0, { from: adopter, value: FEE });

      const balanceBefore = web3.utils.toBN(await web3.eth.getBalance(owner));
      const tx = await petShop.withdraw({ from: owner });
      const gasUsed = web3.utils.toBN(tx.receipt.gasUsed);
      const txInfo = await web3.eth.getTransaction(tx.tx);
      const gasPrice = web3.utils.toBN(txInfo.gasPrice);
      const balanceAfter = web3.utils.toBN(await web3.eth.getBalance(owner));

      const expected = balanceBefore.add(web3.utils.toBN(FEE)).sub(gasUsed.mul(gasPrice));
      assert.equal(balanceAfter.toString(), expected.toString());
      assert.equal(tx.logs[0].event, "FundsWithdrawn");
    });

    it("reverts when there is nothing to withdraw", async () => {
      try {
        await petShop.withdraw({ from: owner });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "nothing to withdraw");
      }
    });

    it("reverts when called by a non-owner", async () => {
      try {
        await petShop.withdraw({ from: other });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "PetShop: caller is not the owner");
      }
    });
  });

  // ---------------------------------------------------------------------
  // Actor 2: Adopter
  // ---------------------------------------------------------------------
  describe("adopt (adopter)", () => {
    it("lets an adopter request a pet by paying the exact fee", async () => {
      const tx = await petShop.adopt(0, { from: adopter, value: FEE });
      assert.equal(tx.logs[0].event, "PetAdopted");

      const pet = await petShop.getPet(0);
      assert.equal(Number(pet.status), 1); // Pending
      assert.equal(pet.adopter, adopter);

      const adopters = await petShop.getAdopters();
      assert.equal(adopters[0], adopter);
    });

    it("reverts when the payment is insufficient", async () => {
      try {
        await petShop.adopt(0, { from: adopter, value: toWei("0.01", "ether") });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "insufficient funds sent for adoption fee");
      }
    });

    it("reverts when adopting a pet that is already pending", async () => {
      await petShop.adopt(0, { from: adopter, value: FEE });
      try {
        await petShop.adopt(0, { from: other, value: FEE });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "not available for adoption");
      }
    });

    it("reverts when adopting a pet that is already adopted", async () => {
      await petShop.adopt(0, { from: adopter, value: FEE });
      await petShop.confirmAdoption(0, { from: owner });
      try {
        await petShop.adopt(0, { from: other, value: FEE });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "not available for adoption");
      }
    });

    it("reverts when the pet id is invalid", async () => {
      try {
        await petShop.adopt(99, { from: adopter, value: FEE });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "invalid pet id");
      }
    });
  });

  // ---------------------------------------------------------------------
  // Actor 3: Veterinarian
  // ---------------------------------------------------------------------
  describe("recordHealthCheck (vet)", () => {
    it("lets the vet record a health check", async () => {
      const tx = await petShop.recordHealthCheck(0, true, "Vaccinated, no issues found", { from: vet });
      assert.equal(tx.logs[0].event, "HealthCheckRecorded");

      const pet = await petShop.getPet(0);
      assert.isTrue(pet.healthChecked);
      assert.equal(pet.healthNotes, "Vaccinated, no issues found");
    });

    it("reverts when called by a non-vet address", async () => {
      try {
        await petShop.recordHealthCheck(0, true, "Looks fine", { from: other });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "not the authorized veterinarian");
      }
    });
  });

  describe("setVet (owner)", () => {
    it("lets the owner appoint a new vet", async () => {
      const tx = await petShop.setVet(other, { from: owner });
      assert.equal(tx.logs[0].event, "VetAppointed");
      assert.equal(await petShop.vet(), other);
    });

    it("reverts when called by a non-owner", async () => {
      try {
        await petShop.setVet(other, { from: adopter });
        assert.fail("Expected revert was not thrown");
      } catch (err) {
        assert.include(err.message, "PetShop: caller is not the owner");
      }
    });
  });
});
