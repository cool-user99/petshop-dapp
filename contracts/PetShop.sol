// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

/// @title PetShop
/// @notice Tracks pets available for adoption in a local pet shop and records
///         the full lifecycle of an adoption (listing, payment, confirmation,
///         health certification) on-chain.
/// @dev Extended version of the Truffle "Pet Shop" tutorial contract. The
///      original tutorial only exposes a single `adopt(petId)` function with
///      no payment and no roles. This version adds three distinct actors
///      (owner, adopter, veterinarian) so that each participant produces its
///      own distinct, auditable transaction type.
contract PetShop {
    /// @notice Maximum number of pets the shop can list at once.
    /// @dev Kept at 16 to mirror the original tutorial's fixed showcase of
    ///      16 pet cards in the front-end grid. A dynamic array (instead of
    ///      a fixed-size `Pet[16]`) is used internally so that `removePet`
    ///      does not waste a permanently "empty" slot, while `addPet` still
    ///      enforces the same 16-pet ceiling for parity with the tutorial UI.
    uint256 public constant MAX_PETS = 16;

    /// @notice Status of a pet listing.
    enum AdoptionStatus {
        Available, // 0 - listed, not yet requested
        Pending, // 1 - adoption requested and paid for, awaiting owner confirmation
        Adopted // 2 - adoption confirmed by the owner
    }

    /// @notice On-chain record for a single pet.
    struct Pet {
        uint256 id;
        string name;
        string breed;
        uint8 age;
        string location;
        string imageUrl;
        uint256 adoptionFeeWei;
        AdoptionStatus status;
        address adopter;
        bool healthChecked;
        string healthNotes;
        bool exists;
    }

    /// @notice Address that deployed the contract and administers the shop.
    address public owner;

    /// @notice Address currently authorized to record health checks.
    address public vet;

    /// @dev All pets ever listed, indexed by id (0-based, matches array index).
    Pet[] private pets;

    /// @dev Total number of pets currently listed (not removed).
    uint256 public activePetCount;

    // ---------------------------------------------------------------------
    // Events - one per state-changing action, each carried by its own
    // transaction so every actor leaves an independent, traceable trail.
    // ---------------------------------------------------------------------

    event PetAdded(uint256 indexed petId, string name, uint256 adoptionFeeWei, address indexed addedBy);
    event PetRemoved(uint256 indexed petId, address indexed removedBy);
    event PetAdopted(uint256 indexed petId, address indexed adopter, uint256 amountPaid);
    event AdoptionConfirmed(uint256 indexed petId, address indexed adopter, address indexed confirmedBy);
    event HealthCheckRecorded(uint256 indexed petId, bool healthy, string notes, address indexed vet);
    event FundsWithdrawn(address indexed to, uint256 amount);
    event VetAppointed(address indexed previousVet, address indexed newVet);

    // ---------------------------------------------------------------------
    // Modifiers
    // ---------------------------------------------------------------------

    modifier onlyOwner() {
        require(msg.sender == owner, "PetShop: caller is not the owner");
        _;
    }

    modifier onlyVet() {
        require(msg.sender == vet, "PetShop: caller is not the authorized veterinarian");
        _;
    }

    modifier validPetId(uint256 petId) {
        require(petId < pets.length && pets[petId].exists, "PetShop: invalid pet id");
        _;
    }

    /// @param initialVet Address authorized to record health checks from deployment.
    ///                   May be the zero address if no vet is appointed yet.
    constructor(address initialVet) {
        owner = msg.sender;
        vet = initialVet;
    }

    // ---------------------------------------------------------------------
    // Actor 1: Owner (pet shop administrator)
    // ---------------------------------------------------------------------

    /// @notice Lists a new pet for adoption.
    /// @param name Pet's display name.
    /// @param breed Pet's breed.
    /// @param age Pet's age in years.
    /// @param location Shelter location / room.
    /// @param imageUrl URL or local path of the pet's picture (stored off-chain).
    /// @param adoptionFeeWei Fee, in wei, an adopter must pay to request this pet.
    /// @return petId Identifier assigned to the newly listed pet.
    function addPet(
        string calldata name,
        string calldata breed,
        uint8 age,
        string calldata location,
        string calldata imageUrl,
        uint256 adoptionFeeWei
    ) external onlyOwner returns (uint256 petId) {
        require(activePetCount < MAX_PETS, "PetShop: pet shop is full (16 pets max)");
        require(bytes(name).length > 0, "PetShop: name cannot be empty");

        petId = pets.length;
        pets.push(
            Pet({
                id: petId,
                name: name,
                breed: breed,
                age: age,
                location: location,
                imageUrl: imageUrl,
                adoptionFeeWei: adoptionFeeWei,
                status: AdoptionStatus.Available,
                adopter: address(0),
                healthChecked: false,
                healthNotes: "",
                exists: true
            })
        );
        activePetCount += 1;

        emit PetAdded(petId, name, adoptionFeeWei, msg.sender);
        return petId;
    }

    /// @notice Removes a pet listing that has not been adopted yet.
    /// @param petId Identifier of the pet to remove.
    function removePet(uint256 petId) external onlyOwner validPetId(petId) {
        require(pets[petId].status == AdoptionStatus.Available, "PetShop: cannot remove a pet that is pending or adopted");

        pets[petId].exists = false;
        activePetCount -= 1;

        emit PetRemoved(petId, msg.sender);
    }

    /// @notice Confirms a pending adoption request, finalizing it.
    /// @dev Must be called after the adopter has paid via `adopt`.
    /// @param petId Identifier of the pet whose adoption is being confirmed.
    function confirmAdoption(uint256 petId) external onlyOwner validPetId(petId) {
        Pet storage pet = pets[petId];
        require(pet.status == AdoptionStatus.Pending, "PetShop: adoption is not pending confirmation");

        pet.status = AdoptionStatus.Adopted;

        emit AdoptionConfirmed(petId, pet.adopter, msg.sender);
    }

    /// @notice Withdraws the accumulated adoption fees to the owner's address.
    function withdraw() external onlyOwner {
        uint256 balance = address(this).balance;
        require(balance > 0, "PetShop: nothing to withdraw");

        (bool sent, ) = payable(owner).call{value: balance}("");
        require(sent, "PetShop: withdrawal transfer failed");

        emit FundsWithdrawn(owner, balance);
    }

    /// @notice Appoints (or replaces) the authorized veterinarian.
    /// @param newVet Address of the new veterinarian.
    function setVet(address newVet) external onlyOwner {
        require(newVet != address(0), "PetShop: vet address cannot be zero");
        address previousVet = vet;
        vet = newVet;
        emit VetAppointed(previousVet, newVet);
    }

    // ---------------------------------------------------------------------
    // Actor 2: Adopter (client)
    // ---------------------------------------------------------------------

    /// @notice Requests adoption of an available pet by paying its adoption fee.
    /// @dev Funds stay escrowed in the contract until the owner calls
    ///      `confirmAdoption` or the shop is closed; this contract keeps the
    ///      tutorial's simplicity and does not implement a refund path.
    /// @param petId Identifier of the pet to adopt.
    function adopt(uint256 petId) external payable validPetId(petId) {
        Pet storage pet = pets[petId];
        require(pet.status == AdoptionStatus.Available, "PetShop: pet is not available for adoption");
        require(msg.value >= pet.adoptionFeeWei, "PetShop: insufficient funds sent for adoption fee");

        pet.status = AdoptionStatus.Pending;
        pet.adopter = msg.sender;

        emit PetAdopted(petId, msg.sender, msg.value);
    }

    // ---------------------------------------------------------------------
    // Actor 3: Veterinarian
    // ---------------------------------------------------------------------

    /// @notice Records a health check / certification for a pet.
    /// @param petId Identifier of the examined pet.
    /// @param healthy Whether the pet was found healthy.
    /// @param notes Free-text notes from the examination.
    function recordHealthCheck(uint256 petId, bool healthy, string calldata notes) external onlyVet validPetId(petId) {
        Pet storage pet = pets[petId];
        pet.healthChecked = healthy;
        pet.healthNotes = notes;

        emit HealthCheckRecorded(petId, healthy, notes, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Read-only accessors
    // ---------------------------------------------------------------------

    /// @notice Returns the full record of a single pet.
    function getPet(uint256 petId) external view validPetId(petId) returns (Pet memory) {
        return pets[petId];
    }

    /// @notice Returns the total number of pet slots ever created (including removed ones).
    function getPetCount() external view returns (uint256) {
        return pets.length;
    }

    /// @notice Returns the adopter address for every listed pet (address(0) if none).
    /// @dev Mirrors the original tutorial's `getAdopters()` for front-end compatibility.
    function getAdopters() external view returns (address[] memory adopters) {
        adopters = new address[](pets.length);
        for (uint256 i = 0; i < pets.length; i++) {
            adopters[i] = pets[i].adopter;
        }
        return adopters;
    }
}
