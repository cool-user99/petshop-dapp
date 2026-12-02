// PetShop DApp front-end logic.
// Plain web3.js + jQuery, no build step, served by lite-server.
// bs-config.json mounts both ./src and ./build/contracts at the same root,
// so the compiled contract artifact is reachable at "PetShop.json" below
// regardless of whether it was produced by Truffle or copied from Hardhat.

const CONTRACT_JSON_URL = "PetShop.json";
const PETS_JSON_URL = "pets.json";

const STATUS_LABELS = ["Disponible", "Adoption en attente de confirmation", "Adopté"];
const NETWORK_NAMES = {
  1: "Ethereum Mainnet",
  5777: "Ganache (local)",
  1337: "Ganache (local)",
  11155111: "Sepolia (testnet)",
};

const App = {
  web3: null,
  contract: null,
  account: null,
  owner: null,
  vet: null,
  petsMeta: [],

  async start() {
    try {
      this.petsMeta = await $.getJSON(PETS_JSON_URL);
      const artifact = await $.getJSON(CONTRACT_JSON_URL);

      if (!window.ethereum) {
        this.showBanner("danger", "MetaMask n'est pas détecté. Installez l'extension et rechargez la page.");
        return;
      }

      this.web3 = new Web3(window.ethereum);

      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      this.account = accounts[0];

      const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
      const chainId = parseInt(chainIdHex, 16);
      this.renderNetwork(chainId);

      const networkData = artifact.networks && artifact.networks[String(chainId)];
      if (!networkData) {
        this.showBanner(
          "danger",
          `Le contrat PetShop n'est pas déployé sur ce réseau (chainId ${chainId}). ` +
            "Vérifiez que Ganache tourne sur 127.0.0.1:7545 et que 'truffle migrate' a été exécuté."
        );
        return;
      }

      this.contract = new this.web3.eth.Contract(artifact.abi, networkData.address);

      this.owner = await this.contract.methods.owner().call();
      this.vet = await this.contract.methods.vet().call();

      this.renderAccount();
      this.renderRolePanels();
      this.bindForms();
      await this.refreshPets();

      window.ethereum.on("accountsChanged", () => window.location.reload());
      window.ethereum.on("chainChanged", () => window.location.reload());
    } catch (err) {
      console.error(err);
      this.showBanner("danger", "Erreur d'initialisation : " + (err.message || err));
    }
  },

  renderAccount() {
    $("#account").text(this.account);
  },

  renderNetwork(chainId) {
    $("#network").text(NETWORK_NAMES[chainId] || `Chain ID ${chainId}`);
  },

  renderRolePanels() {
    const isOwner = this.sameAddress(this.account, this.owner);
    const isVet = this.sameAddress(this.account, this.vet);

    $("#owner-panel").toggleClass("d-none", !isOwner);
    $("#vet-panel").toggleClass("d-none", !isVet);

    let role = "visiteur";
    if (isOwner) role = "propriétaire";
    else if (isVet) role = "vétérinaire";
    $("#role").text(role);
  },

  sameAddress(a, b) {
    return !!a && !!b && a.toLowerCase() === b.toLowerCase();
  },

  async refreshPets() {
    const count = Number(await this.contract.methods.getPetCount().call());
    const $row = $("#pets-row");
    $row.empty();

    for (let id = 0; id < count; id++) {
      const pet = await this.contract.methods.getPet(id).call();
      if (!pet.exists) continue;
      const meta = this.petsMeta[id] || {};
      $row.append(this.renderPetCard(id, pet, meta));
    }

    $(".adopt-btn").on("click", (e) => this.handleAdopt(e));
  },

  renderPetCard(id, pet, meta) {
    const status = Number(pet.status);
    const feeEth = this.web3.utils.fromWei(pet.adoptionFeeWei, "ether");
    const statusBadgeClass = ["bg-success", "bg-warning text-dark", "bg-secondary"][status];
    const adoptDisabled = status !== 0 ? "disabled" : "";
    const healthBadge = pet.healthChecked
      ? '<span class="badge bg-info text-dark">Contrôle sanitaire OK</span>'
      : '<span class="badge bg-light text-dark border">Non examiné par un vétérinaire</span>';

    return `
      <div class="col-md-3 pet-card">
        <div class="card h-100">
          <img src="${meta.image || ""}" alt="${pet.name}" />
          <div class="card-body">
            <h5 class="card-title">${pet.name} <small class="text-muted">#${id}</small></h5>
            <p class="card-text mb-1">${pet.breed} — ${pet.age} an(s)</p>
            <p class="card-text mb-1 text-muted">${pet.location}</p>
            <p class="card-text mb-1">Frais : <strong>${feeEth} ETH</strong></p>
            <span class="badge ${statusBadgeClass} badge-adopted">${STATUS_LABELS[status]}</span>
            <div class="mt-2">${healthBadge}</div>
          </div>
          <div class="card-footer">
            <button class="btn btn-primary w-100 adopt-btn" data-id="${id}" data-fee="${pet.adoptionFeeWei}" ${adoptDisabled}>
              ${status === 0 ? "Adopter" : "Indisponible"}
            </button>
          </div>
        </div>
      </div>
    `;
  },

  async handleAdopt(e) {
    const id = $(e.currentTarget).data("id");
    const fee = $(e.currentTarget).data("fee").toString();

    try {
      this.showBanner("info", `Transaction d'adoption envoyée pour l'animal #${id}...`);
      await this.contract.methods.adopt(id).send({ from: this.account, value: fee });
      this.showBanner("success", `Adoption demandée pour l'animal #${id}. En attente de confirmation du propriétaire.`);
      await this.refreshPets();
    } catch (err) {
      console.error(err);
      this.showBanner("danger", "Échec de l'adoption : " + this.extractError(err));
    }
  },

  bindForms() {
    $("#add-pet-form").on("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        const feeWei = this.web3.utils.toWei(f.get("feeEth"), "ether");
        await this.contract.methods
          .addPet(f.get("name"), f.get("breed"), f.get("age"), f.get("location"), f.get("imageUrl"), feeWei)
          .send({ from: this.account });
        this.showBanner("success", `Animal "${f.get("name")}" ajouté.`);
        e.target.reset();
        await this.refreshPets();
      } catch (err) {
        this.showBanner("danger", "Échec de l'ajout : " + this.extractError(err));
      }
    });

    $("#confirm-adoption-form").on("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await this.contract.methods.confirmAdoption(f.get("petId")).send({ from: this.account });
        this.showBanner("success", `Adoption de l'animal #${f.get("petId")} confirmée.`);
        e.target.reset();
        await this.refreshPets();
      } catch (err) {
        this.showBanner("danger", "Échec de la confirmation : " + this.extractError(err));
      }
    });

    $("#withdraw-btn").on("click", async () => {
      try {
        await this.contract.methods.withdraw().send({ from: this.account });
        this.showBanner("success", "Fonds retirés avec succès.");
      } catch (err) {
        this.showBanner("danger", "Échec du retrait : " + this.extractError(err));
      }
    });

    $("#set-vet-form").on("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await this.contract.methods.setVet(f.get("vetAddress")).send({ from: this.account });
        this.showBanner("success", "Vétérinaire mis à jour.");
        e.target.reset();
      } catch (err) {
        this.showBanner("danger", "Échec de la nomination : " + this.extractError(err));
      }
    });

    $("#health-check-form").on("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await this.contract.methods
          .recordHealthCheck(f.get("petId"), f.get("healthy") === "true", f.get("notes"))
          .send({ from: this.account });
        this.showBanner("success", `Contrôle sanitaire enregistré pour l'animal #${f.get("petId")}.`);
        e.target.reset();
        await this.refreshPets();
      } catch (err) {
        this.showBanner("danger", "Échec de l'enregistrement : " + this.extractError(err));
      }
    });
  },

  extractError(err) {
    return (err && err.message) || String(err);
  },

  showBanner(type, message) {
    $("#status-banner")
      .removeClass("alert-info alert-success alert-danger d-none")
      .addClass(`alert-${type}`)
      .text(message);
  },
};

$(() => App.start());
