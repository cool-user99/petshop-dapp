// PetShop DApp front-end logic.
// Plain web3.js + jQuery, no build step, served by lite-server.
// bs-config.json mounts both ./src and ./build/contracts at the same root,
// so the compiled contract artifact is reachable at "PetShop.json" below
// regardless of whether it was produced by Truffle or copied from Hardhat.

const CONTRACT_JSON_URL = "PetShop.json";
const PETS_JSON_URL = "pets.json";
// Read-only fallback so the catalogue is visible even without a wallet
// extension installed/connected (only sending a transaction needs one).
const FALLBACK_RPC_URL = "http://127.0.0.1:7545";
const GANACHE_CHAIN_ID_HEX = "0x539"; // 1337

const STATUS_LABELS = ["Disponible", "Adoption en attente de confirmation", "Adopté"];
const NETWORK_NAMES = {
  1: "Ethereum Mainnet",
  5777: "Ganache (local)",
  1337: "Ganache (local)",
  11155111: "Sepolia (testnet)",
};

const App = {
  artifact: null,
  readContract: null, // always available (HTTP provider), used for all view calls
  contract: null, // only set once a wallet is connected, used to send transactions
  account: null,
  owner: null,
  vet: null,
  petsMeta: [],
  walletConnected: false,

  async start() {
    try {
      this.petsMeta = await $.getJSON(PETS_JSON_URL);
      this.artifact = await $.getJSON(CONTRACT_JSON_URL);

      await this.initReadOnly();
      await this.refreshPets();

      if (window.ethereum) {
        await this.connectWallet();
        window.ethereum.on("accountsChanged", () => window.location.reload());
        window.ethereum.on("chainChanged", () => window.location.reload());
      } else {
        this.showBanner(
          "warning",
          "MetaMask n'est pas détecté : vous pouvez consulter le catalogue, mais pas adopter ni administrer le contrat. Installez l'extension et rechargez la page pour effectuer des transactions."
        );
      }

      this.bindForms();
    } catch (err) {
      console.error(err);
      this.showBanner("danger", "Erreur d'initialisation : " + (err.message || err));
    }
  },

  // Truffle keys build/contracts/PetShop.json's "networks" map by the
  // network's net_version (net_version != chainId on Ganache 7 - e.g.
  // net_version "1796255066409" vs chainId 1337), so the contract address
  // must be looked up by net_version, not by eth_chainId. chainId is only
  // used for the human-readable network label in the navbar.
  async lookupNetworkData(netVersion) {
    const networkData = this.artifact.networks && this.artifact.networks[String(netVersion)];
    if (!networkData) {
      throw new Error(
        `Le contrat PetShop n'est pas déployé sur ce réseau (net_version ${netVersion}). ` +
          "Vérifiez que Ganache tourne sur 127.0.0.1:7545 et que 'truffle migrate' a été exécuté."
      );
    }
    return networkData;
  },

  // Sets up readContract against the local Ganache RPC directly, independent
  // of any injected wallet, so the pet grid always has data to show.
  async initReadOnly() {
    const readWeb3 = new Web3(new Web3.providers.HttpProvider(FALLBACK_RPC_URL));
    const chainId = Number(await readWeb3.eth.getChainId());
    this.renderNetwork(chainId);

    const netVersion = await this.rpcCall(FALLBACK_RPC_URL, "net_version");
    const networkData = await this.lookupNetworkData(netVersion);

    this.readContract = new readWeb3.eth.Contract(this.artifact.abi, networkData.address);
    this.owner = await this.readContract.methods.owner().call();
    this.vet = await this.readContract.methods.vet().call();
  },

  // Requests MetaMask access and sets up a write-capable contract instance.
  // Safe to call even if the user rejects the connection: the read-only
  // catalogue keeps working either way.
  async connectWallet() {
    try {
      const web3 = new Web3(window.ethereum);
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      this.account = accounts[0];

      await this.ensureGanacheNetwork();

      const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
      this.renderNetwork(parseInt(chainIdHex, 16));

      const netVersion = await window.ethereum.request({ method: "net_version" });
      const networkData = await this.lookupNetworkData(netVersion);

      this.contract = new web3.eth.Contract(this.artifact.abi, networkData.address);
      this.walletConnected = true;

      this.renderAccount();
      this.renderRolePanels();
      await this.refreshPets();
    } catch (err) {
      console.error(err);
      this.showBanner("warning", "Connexion au portefeuille impossible : " + this.extractError(err));
    }
  },

  // Asks MetaMask (EIP-3326) to switch its active network for this site to
  // Ganache Local. If the user never added that network, MetaMask rejects
  // with error code 4902, in which case we fall back to EIP-3085 to add it
  // first. This removes the need to hunt through MetaMask's menus manually.
  //
  // Skips the request entirely when already on the right chain: calling
  // wallet_switchEthereumChain unconditionally on every page load/reload
  // can queue a redundant approval behind real transaction requests in
  // some MetaMask versions, causing "a previous transaction is still
  // being signed" / stuck confirm dialogs after a few reloads.
  async ensureGanacheNetwork() {
    const currentChainIdHex = await window.ethereum.request({ method: "eth_chainId" });
    if (currentChainIdHex.toLowerCase() === GANACHE_CHAIN_ID_HEX.toLowerCase()) return;

    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: GANACHE_CHAIN_ID_HEX }],
      });
    } catch (switchErr) {
      if (switchErr.code !== 4902) throw switchErr;
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: GANACHE_CHAIN_ID_HEX,
            chainName: "Ganache Local",
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: [FALLBACK_RPC_URL],
          },
        ],
      });
    }
  },

  // Minimal raw JSON-RPC call, used for net_version which web3.js v4 no
  // longer exposes through a high-level method.
  async rpcCall(url, method) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method, params: [], id: 1 }),
    });
    const json = await res.json();
    if (json.error) throw new Error(json.error.message);
    return json.result;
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
    const count = Number(await this.readContract.methods.getPetCount().call());
    const $row = $("#pets-row");
    $row.empty();

    for (let id = 0; id < count; id++) {
      const pet = await this.readContract.methods.getPet(id).call();
      if (!pet.exists) continue;
      const meta = this.petsMeta[id] || {};
      $row.append(this.renderPetCard(id, pet, meta));
    }

    $(".adopt-btn").on("click", (e) => this.handleAdopt(e));
  },

  renderPetCard(id, pet, meta) {
    const status = Number(pet.status);
    const feeEth = Web3.utils.fromWei(pet.adoptionFeeWei, "ether");
    const statusBadgeClass = ["bg-success", "bg-warning text-dark", "bg-secondary"][status];
    const adoptDisabled = status !== 0 || !this.walletConnected ? "disabled" : "";
    const healthBadge = pet.healthChecked
      ? '<span class="badge bg-info text-dark">Contrôle sanitaire OK</span>'
      : '<span class="badge bg-light text-dark border">Non examiné par un vétérinaire</span>';

    return `
      <div class="col-md-3 pet-card">
        <div class="card h-100">
          <img src="${meta.image || pet.imageUrl || ""}" alt="${pet.name}" />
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
              ${status !== 0 ? "Indisponible" : this.walletConnected ? "Adopter" : "Connectez MetaMask"}
            </button>
          </div>
        </div>
      </div>
    `;
  },

  requireWallet() {
    if (!this.walletConnected) {
      this.showBanner("warning", "Connectez MetaMask pour effectuer cette action.");
      return false;
    }
    return true;
  },

  async handleAdopt(e) {
    if (!this.requireWallet()) return;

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
      if (!this.requireWallet()) return;
      const f = new FormData(e.target);
      try {
        const feeWei = Web3.utils.toWei(f.get("feeEth"), "ether");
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

    $("#remove-pet-form").on("submit", async (e) => {
      e.preventDefault();
      if (!this.requireWallet()) return;
      const f = new FormData(e.target);
      try {
        await this.contract.methods.removePet(f.get("petId")).send({ from: this.account });
        this.showBanner("success", `Animal #${f.get("petId")} retiré.`);
        e.target.reset();
        await this.refreshPets();
      } catch (err) {
        this.showBanner("danger", "Échec du retrait : " + this.extractError(err));
      }
    });

    $("#confirm-adoption-form").on("submit", async (e) => {
      e.preventDefault();
      if (!this.requireWallet()) return;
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
      if (!this.requireWallet()) return;
      try {
        await this.contract.methods.withdraw().send({ from: this.account });
        this.showBanner("success", "Fonds retirés avec succès.");
      } catch (err) {
        this.showBanner("danger", "Échec du retrait : " + this.extractError(err));
      }
    });

    $("#set-vet-form").on("submit", async (e) => {
      e.preventDefault();
      if (!this.requireWallet()) return;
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
      if (!this.requireWallet()) return;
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
      .removeClass("alert-info alert-success alert-danger alert-warning d-none")
      .addClass(`alert-${type}`)
      .text(message);
  },
};

$(() => App.start());
