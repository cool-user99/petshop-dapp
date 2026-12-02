# Rapport de projet — PetShop DApp

**Développement d'applications décentralisées (DApps)**
5e année cycle ingénieur, Cloud Computing & Réseaux — EPI Digital School, Sousse

**Sujet** : Projet 1 — Blockchain PETSHOP (système de suivi d'adoption d'animaux)
**Référence** : tutoriel Truffle *Ethereum Pet Shop* ([archive.trufflesuite.com/guides/pet-shop](https://archive.trufflesuite.com/guides/pet-shop/)) et [msharekh/tracking-system-pet-shop](https://github.com/msharekh/tracking-system-pet-shop)

---

## Sommaire

1. [Objectif de l'application et avantages d'une approche décentralisée](#1-objectif-de-lapplication-et-avantages-dune-approche-décentralisée)
2. [Acteurs](#2-acteurs)
3. [Fonctionnalités clés](#3-fonctionnalités-clés)
4. [Transactions par acteur](#4-transactions-par-acteur)
5. [Intégration blockchain](#5-intégration-blockchain)
6. [Tutoriel de déploiement pas à pas](#6-tutoriel-de-déploiement-pas-à-pas)
7. [Diagrammes](#7-diagrammes)
8. [Tests](#8-tests)
9. [Limites et perspectives](#9-limites-et-perspectives)
10. [Conclusion](#10-conclusion)

---

## 1. Objectif de l'application et avantages d'une approche décentralisée

### 1.1 Objectif

PetShop DApp numérise le suivi d'adoption d'animaux d'un refuge : chaque
animal disponible est listé on-chain par le gérant, chaque demande
d'adoption est payée et enregistrée sous forme de transaction, chaque
contrôle sanitaire est certifié par un vétérinaire autorisé. L'objectif
pédagogique est de dépasser le tutoriel Truffle d'origine (une seule
fonction `adopt()`, sans paiement ni rôle) pour illustrer un flux
multi-acteurs complet, représentatif d'un cas d'usage réel de traçabilité.

### 1.2 Pourquoi la blockchain pour ce cas d'usage

| Avantage | Application concrète dans PetShop DApp |
|---|---|
| **Traçabilité immuable** | Chaque étape du cycle de vie d'une adoption (listing, demande, confirmation, contrôle sanitaire) est un événement (`event`) horodaté et non modifiable, consultable par quiconque sur l'explorateur de blocs. |
| **Absence d'autorité centrale falsifiable** | Aucun administrateur de base de données ne peut réécrire discrètement l'historique « cet animal a bien été adopté le ... » : la donnée vit dans le consensus du réseau, pas dans un serveur privé du refuge. |
| **Preuve de propriété / d'adoption** | L'adresse Ethereum de l'adoptant est enregistrée directement dans le contrat (`getAdopters`, champ `adopter` du struct `Pet`) : c'est une preuve vérifiable indépendamment du refuge. |
| **Paiement sans intermédiaire** | Les frais d'adoption transitent directement du portefeuille de l'adoptant vers le contrat (`adopt` est `payable`), sans passerelle de paiement tierce ni compte bancaire intermédiaire. |
| **Transparence multi-parties** | Le vétérinaire, le refuge et l'adoptant partagent la même source de vérité sans avoir à se faire confiance mutuellement ni à synchroniser des systèmes différents. |

### 1.3 Limites honnêtes

| Limite | Détail |
|---|---|
| **Coût du gas** | Chaque transaction (ajout d'animal, adoption, confirmation, contrôle sanitaire, retrait) coûte du gas. Sur mainnet, ce coût serait prohibitif pour un refuge à but non lucratif ; un déploiement réel viserait un rollup L2 ou une chaîne à faible coût. |
| **Stockage des images hors chaîne** | Les photos des animaux (`imageUrl`) sont de simples chaînes de caractères stockées on-chain, mais les fichiers eux-mêmes sont hébergés hors chaîne (ici : fichiers SVG locaux ; en production : IPFS ou un CDN). La disponibilité des images dépend donc d'une infrastructure centralisée tierce. |
| **Données personnelles vs RGPD** | L'adresse Ethereum d'un adoptant, une fois inscrite dans `adopt()`, est publique et immuable. Si cette adresse est un jour reliée à l'identité civile de la personne (KYC, recoupement), il est impossible d'exercer un « droit à l'oubli » RGPD sur une blockchain publique : la donnée ne peut être supprimée, seulement contextualisée hors chaîne. |
| **Pas de remboursement automatique** | Le contrat n'implémente pas de mécanisme d'annulation/remboursement si le propriétaire refuse finalement une adoption après paiement (simplification pédagogique, documentée en section 9). |
| **Finalité et erreurs humaines** | Une erreur dans un formulaire (mauvais ID, mauvaise adresse de vétérinaire) produit une transaction confirmée et coûteuse à corriger, contrairement à une simple ligne de base de données qu'on peut corriger par un `UPDATE`. |

---

## 2. Acteurs

| Acteur | Rôle | Droits on-chain |
|---|---|---|
| **1. Propriétaire du pet shop** (`owner`) | Administre le refuge : gère le catalogue d'animaux, valide les adoptions, gère la trésorerie et nomme le vétérinaire. Unique adresse définie à la construction du contrat (`msg.sender` du déploiement). | `addPet`, `removePet`, `confirmAdoption`, `withdraw`, `setVet` (modificateur `onlyOwner`) |
| **2. Adoptant** (client) | Toute adresse Ethereum souhaitant adopter un animal disponible, en payant les frais d'adoption fixés par le propriétaire. | `adopt` (fonction `payable`, ouverte à toute adresse) |
| **3. Vétérinaire** (rôle autorisé) | Adresse unique nommée par le propriétaire (`setVet`), habilitée à certifier l'état de santé d'un animal. | `recordHealthCheck` (modificateur `onlyVet`) |

---

## 3. Fonctionnalités clés

- **`addPet(name, breed, age, location, imageUrl, adoptionFeeWei)`** — liste un nouvel animal (owner uniquement, maximum 16 animaux actifs).
- **`removePet(petId)`** — retire un animal non encore demandé en adoption (owner uniquement).
- **`adopt(petId)` (`payable`)** — demande l'adoption d'un animal disponible en payant au moins les frais fixés ; passe le statut à *Pending*.
- **`confirmAdoption(petId)`** — valide définitivement une adoption en attente ; passe le statut à *Adopted* (owner uniquement).
- **`recordHealthCheck(petId, healthy, notes)`** — enregistre un contrôle sanitaire (vétérinaire uniquement).
- **`withdraw()`** — transfère le solde du contrat (les frais perçus) vers le propriétaire.
- **`setVet(address)`** — nomme ou remplace le vétérinaire autorisé.
- **`getPet(petId)` / `getPetCount()` / `getAdopters()`** — accès en lecture (gratuits, `view`), utilisés par le front-end pour afficher la grille d'animaux.
- **Événements** : `PetAdded`, `PetRemoved`, `PetAdopted`, `AdoptionConfirmed`, `HealthCheckRecorded`, `FundsWithdrawn`, `VetAppointed` — un événement par action, formant l'historique auditable de la section 1.2.

Le contrat conserve une limite de **16 animaux actifs maximum**, comme la
grille de 16 cartes du tutoriel d'origine. Le choix a été fait d'utiliser
un tableau dynamique (`Pet[] private pets`) plutôt qu'un tableau fixe
`Pet[16]` : cela permet à `removePet` de libérer un emplacement sans
laisser de « trou » permanent dans un tableau de taille fixe, tout en
conservant la même limite fonctionnelle de 16 animaux *actifs* simultanés
via le compteur `activePetCount`.

---

## 4. Transactions par acteur

Le tableau suivant détaille, pour chaque participant, une transaction
type observée sur le réseau local Ganache (frais de gas et montants
donnés à titre indicatif, réseau local, prix du gas ≈ 2–3,5 gwei).

| Acteur | Fonction appelée | Paramètres (exemple) | Valeur envoyée (ETH) | Gas estimé* | Event émis |
|---|---|---|---|---|---|
| Propriétaire | `addPet` | `("Sparky", "Border Collie", 2, "Enclosure 1", "images/pet-01.svg", 50000000000000000)` | 0 | ≈ 170 000 | `PetAdded(petId, name, adoptionFeeWei, addedBy)` |
| Adoptant | `adopt` | `(0)` | 0.05 (= frais exact) | ≈ 70 000 | `PetAdopted(petId, adopter, amountPaid)` |
| Propriétaire | `confirmAdoption` | `(0)` | 0 | ≈ 45 000 | `AdoptionConfirmed(petId, adopter, confirmedBy)` |
| Vétérinaire | `recordHealthCheck` | `(0, true, "Vacciné, aucun problème détecté")` | 0 | ≈ 55 000 | `HealthCheckRecorded(petId, healthy, notes, vet)` |
| Propriétaire | `withdraw` | `()` | 0 (encaisse 0.05 ETH du contrat) | ≈ 35 000 | `FundsWithdrawn(to, amount)` |
| Propriétaire | `setVet` | `(0xFFcf8F...09f0)` | 0 | ≈ 30 000 | `VetAppointed(previousVet, newVet)` |

*\* Gas mesuré lors de l'exécution de la suite de tests (`npx truffle test`) sur Ganache local ; la valeur exacte dépend de la longueur des chaînes de caractères passées en paramètre et de l'état déjà présent en mémoire du contrat.*

---

## 5. Intégration blockchain

### 5.1 Contrats intelligents déployés

| Contrat | Rôle |
|---|---|
| `Migrations.sol` | Contrat de bookkeeping standard généré par Truffle : garde en mémoire le numéro de la dernière migration exécutée sur un réseau donné, pour éviter de rejouer deux fois le même script de déploiement. |
| `PetShop.sol` | Contrat métier unique portant toute la logique des trois acteurs (voir sections 2 à 4). Un seul contrat a été jugé suffisant : les trois rôles sont de simples adresses (`owner`, `vet`, `msg.sender` de l'adoptant) vérifiées par des modificateurs, ce qui évite la complexité (et le coût en gas des appels inter-contrats) d'une architecture multi-contrats pour un périmètre de ce niveau. |

### 5.2 Pourquoi un contrat unique plutôt qu'une architecture modulaire

Un découpage en plusieurs contrats (ex. `PetRegistry` + `AdoptionManager`
+ `VetRegistry`) apporterait de la séparation des responsabilités mais
ajouterait des appels externes (`CALL`) entre contrats, donc plus de gas
et plus de surface d'attaque (réentrance inter-contrats). Pour un
périmètre pédagogique où les trois rôles partagent le même état (la
liste des animaux), un contrat unique avec des modificateurs
(`onlyOwner`, `onlyVet`) est plus lisible, moins coûteux et plus sûr.

### 5.3 Déploiement sur réseau local (Ganache)

Le déploiement est piloté par deux scripts de migration Truffle,
exécutés dans l'ordre par `truffle migrate` :

1. `migrations/1_initial_migration.js` déploie `Migrations.sol`.
2. `migrations/2_deploy_contracts.js` déploie `PetShop.sol` en passant
   `accounts[1]` comme vétérinaire initial, puis appelle `addPet` seize
   fois (une fois par entrée de `src/pets.json`) pour pré-remplir la
   grille d'animaux affichée par le front-end.

Truffle conserve la correspondance *réseau → adresse déployée* dans
`build/contracts/PetShop.json` (clé `networks`), que le front-end lit
directement via `web3.js` pour instancier le contrat sur le réseau
actif de MetaMask.

### 5.4 Procédure pour un déploiement sur un testnet public (Sepolia)

Cette procédure est **documentée mais non exécutée** dans le cadre de ce
mini-projet universitaire (aucune clé réelle n'a été utilisée, voir
consigne de sécurité) :

1. **Créer un compte dédié au testnet** dans MetaMask (jamais un compte
   détenant des fonds réels) et récupérer sa phrase mnémonique dans un
   fichier `.env` **non commité** (`.gitignore` existant le couvre déjà
   via la règle `.env`).
2. **Obtenir un endpoint RPC Sepolia** chez un fournisseur (Infura ou
   Alchemy) et noter l'URL HTTPS + la clé API.
3. **Financer le compte** via un faucet Sepolia public (ETH de test
   gratuit).
4. **Installer le provider HD Wallet** :
   ```bash
   npm install --save-dev @truffle/hdwallet-provider
   ```
5. **Étendre `truffle-config.js`** avec un réseau `sepolia` :
   ```js
   require("dotenv").config();
   const HDWalletProvider = require("@truffle/hdwallet-provider");

   module.exports = {
     networks: {
       development: { host: "127.0.0.1", port: 7545, network_id: "*" },
       sepolia: {
         provider: () =>
           new HDWalletProvider(process.env.MNEMONIC, process.env.SEPOLIA_RPC_URL),
         network_id: 11155111,
         confirmations: 2,
         timeoutBlocks: 200,
         skipDryRun: true,
       },
     },
     // ...compilers inchangé
   };
   ```
6. **Déployer** : `npx truffle migrate --network sepolia`.
7. **Mettre à jour MetaMask** côté front-end : sélectionner le réseau
   Sepolia (chainId `11155111`) ; `app.js` lira automatiquement
   l'adresse correspondante dans `PetShop.json` (clé `networks["11155111"]`)
   sans aucune autre modification de code, grâce à la résolution
   dynamique du réseau déjà en place dans `App.start()`.
8. **Vérifier le contrat** sur Etherscan (Sepolia) pour que le code
   source soit lisible publiquement — bonne pratique de transparence,
   cohérente avec l'argument de traçabilité de la section 1.2.

---

## 6. Tutoriel de déploiement pas à pas

Chaque commande ci-dessous a réellement été exécutée lors de la
réalisation de ce projet (sorties fournies au besoin dans la session de
développement). Reproduisez-les dans l'ordre sur votre machine.

### Étape 1 — Vérifier les prérequis

```bash
node -v        # v22.17.0 utilisé pour ce projet
npm -v         # 10.9.2
npx truffle version
```

> [CAPTURE: terminal affichant la sortie de `npx truffle version` (Truffle, Ganache, Solidity, Node, Web3.js)]

### Étape 2 — Installer les dépendances

```bash
git clone <ce-repo>
cd mini-projet
npm install
```

### Étape 3 — Démarrer Ganache (Terminal 1)

```bash
npx ganache --port 7545 --deterministic --wallet.totalAccounts 10
```

Gardez ce terminal ouvert tout le long de la démonstration.

> [CAPTURE: terminal Ganache listant les 10 comptes de test et leur solde de 1000 ETH]

### Étape 4 — Compiler les contrats (Terminal 2)

```bash
npx truffle compile
```

> [CAPTURE: sortie de `truffle compile` montrant "Compiled successfully using: solc 0.8.21"]

### Étape 5 — Déployer (migrer) les contrats

```bash
npx truffle migrate --network development
```

> [CAPTURE: sortie de `truffle migrate` montrant l'adresse déployée de PetShop et le message "PetShop deployed at ... with 16 seeded pets"]

### Étape 6 — Lancer les tests

```bash
npx truffle test --network development
```

> [CAPTURE: sortie de `truffle test` montrant les tests Solidity et JavaScript, se terminant par "26 passing"]

### Étape 7 — Configurer MetaMask

1. Ouvrir MetaMask → Réseaux → Ajouter un réseau manuellement.
2. Renseigner : Nom = `Ganache Local`, URL RPC = `http://127.0.0.1:7545`, ID de chaîne = `1337`, Symbole = `ETH`.
3. Importer le compte propriétaire (`accounts[0]`) via sa clé privée affichée par Ganache.
4. Importer également le compte vétérinaire (`accounts[1]`) et un troisième compte quelconque pour jouer l'adoptant.

> [CAPTURE: écran MetaMask "Ajouter un réseau" rempli avec les informations Ganache Local]
> [CAPTURE: écran MetaMask "Importer un compte" avec la clé privée du compte propriétaire]
> [CAPTURE: MetaMask affichant les 3 comptes importés (propriétaire, vétérinaire, adoptant) avec leurs soldes en ETH de test]

### Étape 8 — Lancer le front-end (Terminal 3)

```bash
npm run dev
```

Le navigateur s'ouvre automatiquement sur `http://localhost:3000`.

> [CAPTURE: page d'accueil de la DApp avec la grille des 16 animaux, avant connexion MetaMask]

### Étape 9 — Se connecter avec MetaMask (rôle propriétaire)

1. Sélectionner le compte `accounts[0]` dans MetaMask.
2. Autoriser la connexion du site lorsque la popup MetaMask apparaît.
3. Vérifier que le badge de rôle affiche « propriétaire » et que le panneau admin apparaît.

> [CAPTURE: popup MetaMask de connexion/autorisation du site]
> [CAPTURE: navbar de la DApp affichant le compte connecté, le réseau "Ganache (local)" et le badge "propriétaire"]
> [CAPTURE: panneau Propriétaire visible avec les formulaires Ajouter un animal / Confirmer une adoption / Retirer les fonds / Nommer le vétérinaire]

### Étape 10 — Démonstration : transaction de l'adoptant

1. Changer de compte actif dans MetaMask vers le compte adoptant.
2. Cliquer sur « Adopter » pour un animal disponible.
3. Confirmer la transaction (avec la valeur en ETH envoyée) dans la popup MetaMask.

> [CAPTURE: popup MetaMask de confirmation de transaction `adopt`, montrant la valeur ETH envoyée et l'estimation de gas]
> [CAPTURE: carte de l'animal passée au statut "Adoption en attente de confirmation" après la transaction]

### Étape 11 — Démonstration : confirmation par le propriétaire

1. Revenir au compte propriétaire dans MetaMask.
2. Dans le panneau admin, saisir l'ID de l'animal et cliquer sur « Confirmer ».

> [CAPTURE: carte de l'animal affichant le badge "Adopté" après confirmation]

### Étape 12 — Démonstration : contrôle sanitaire par le vétérinaire

1. Changer de compte actif vers le compte vétérinaire.
2. Vérifier que le panneau Vétérinaire apparaît (et que le panneau admin disparaît).
3. Saisir l'ID de l'animal, cocher « Sain », ajouter une note, et valider.

> [CAPTURE: panneau Vétérinaire avec le formulaire de contrôle sanitaire rempli]
> [CAPTURE: carte de l'animal affichant le badge "Contrôle sanitaire OK"]

### Étape 13 — Démonstration : retrait des fonds

1. Revenir au compte propriétaire.
2. Cliquer sur « Retirer les fonds du contrat ».

> [CAPTURE: popup MetaMask de confirmation de la transaction `withdraw`]
> [CAPTURE: message de succès affiché dans la bannière de statut de la DApp]

---

## 7. Diagrammes

### 7.1 Architecture

```mermaid
flowchart LR
    subgraph Client["Navigateur (client)"]
        UI["Front-end<br/>HTML + Bootstrap + jQuery"]
        W3["web3.js"]
        MM["Extension MetaMask"]
        UI --> W3
        W3 <--> MM
    end

    subgraph Dev["Outils de développement"]
        TRUFFLE["Truffle<br/>compile / migrate / test"]
    end

    subgraph Chain["Blockchain Ethereum"]
        GANACHE["Ganache (local, 127.0.0.1:7545)<br/>ou testnet Sepolia"]
        CONTRACT["Contrat PetShop.sol"]
        GANACHE --- CONTRACT
    end

    MM <--> |"JSON-RPC (eth_sendTransaction, eth_call)"| GANACHE
    TRUFFLE -- "déploie (migrations/)" --> GANACHE
    UI -- "lit l'ABI compilée" --> ARTIFACT["build/contracts/PetShop.json"]
    TRUFFLE -- "génère" --> ARTIFACT
```

### 7.2 Séquence d'une adoption complète

```mermaid
sequenceDiagram
    actor Owner as Propriétaire
    actor Adopter as Adoptant
    actor Vet as Vétérinaire
    participant DApp as Front-end (web3.js)
    participant SC as Contrat PetShop

    Owner->>DApp: Connexion MetaMask (compte owner)
    Owner->>DApp: Remplit le formulaire "Ajouter un animal"
    DApp->>SC: addPet(name, breed, age, location, imageUrl, fee)
    SC-->>DApp: event PetAdded(petId, ...)
    DApp-->>Owner: Animal visible dans la grille

    Adopter->>DApp: Connexion MetaMask (compte adoptant)
    Adopter->>DApp: Clique "Adopter" sur l'animal
    DApp->>SC: adopt(petId) { value: fee }
    SC-->>DApp: event PetAdopted(petId, adopter, amount)
    DApp-->>Adopter: Statut "En attente de confirmation"

    Owner->>DApp: Connexion MetaMask (compte owner)
    Owner->>DApp: Confirme l'adoption pour petId
    DApp->>SC: confirmAdoption(petId)
    SC-->>DApp: event AdoptionConfirmed(petId, adopter, owner)
    DApp-->>Owner: Statut "Adopté"

    Vet->>DApp: Connexion MetaMask (compte vétérinaire)
    Vet->>DApp: Renseigne le contrôle sanitaire pour petId
    DApp->>SC: recordHealthCheck(petId, healthy, notes)
    SC-->>DApp: event HealthCheckRecorded(petId, ...)
    DApp-->>Vet: Badge "Contrôle sanitaire OK"

    Owner->>DApp: Clique "Retirer les fonds"
    DApp->>SC: withdraw()
    SC-->>DApp: event FundsWithdrawn(owner, amount)
    DApp-->>Owner: Solde du contrat transféré
```

---

## 8. Tests

Deux suites de tests ont été écrites et passent entièrement sur Ganache local :

- **`test/TestAdoption.sol`** (Solidity, 6 tests) — vérifie l'état produit
  par la migration : 16 animaux pré-remplis, premier animal nommé
  "Sparky" et disponible, propriétaire et vétérinaire bien définis,
  cohérence de `getAdopters()`.
- **`test/petshop.test.js`** (Mocha/Chai, 20 tests) — couvre chaque
  fonction métier côté succès **et** côté échec :
  - `addPet` : succès + rejet pour un appelant non-owner + rejet au-delà
    de 16 animaux.
  - `removePet` : succès + rejet si l'animal est déjà en attente
    d'adoption.
  - `confirmAdoption` : succès + rejet si aucune adoption en attente +
    rejet pour un appelant non-owner.
  - `withdraw` : succès avec vérification exacte du solde (net du gas
    consommé) + rejet si rien à retirer + rejet pour un non-owner.
  - `adopt` : succès avec paiement exact + rejet pour paiement
    insuffisant + rejet pour un animal déjà en attente + rejet pour un
    animal déjà adopté + rejet pour un ID invalide.
  - `recordHealthCheck` : succès + rejet pour un appelant non-vétérinaire.
  - `setVet` : succès + rejet pour un appelant non-owner.

**Résultat obtenu** : `26 passing` (voir capture à l'étape 6 du tutoriel).

---

## 9. Limites et perspectives

- **Pas de remboursement** : si le propriétaire ne confirme jamais une
  adoption en attente, les fonds restent bloqués dans le contrat jusqu'à
  un `withdraw()` global (pas de retrait ciblé par l'adoptant). Une
  version future ajouterait une fonction `cancelAdoption` avec remboursement.
- **Un seul vétérinaire actif à la fois** : `vet` est une adresse unique.
  Une liste de vétérinaires autorisés (`mapping(address => bool)`)
  permettrait plusieurs intervenants simultanés.
- **Images hors chaîne non garanties** : passer à IPFS (via un service
  comme Pinata ou web3.storage) rendrait le lien entre l'animal et sa
  photo aussi résistant à la censure que le reste des données.
- **Pas de pagination** : `getPet` est appelé en boucle côté front-end
  pour les 16 animaux ; une architecture avec davantage d'animaux
  nécessiterait une indexation hors chaîne (The Graph) plutôt que des
  appels `view` répétés.
- **Gas sur réseau public** : un déploiement réel viserait une chaîne
  L2 (Base, Arbitrum, Polygon) pour rendre les frais d'adoption et
  d'administration négligeables par rapport au service rendu.

---

## 10. Conclusion

Ce projet a permis de transformer le tutoriel Truffle *Pet Shop*
— une démonstration pédagogique à fonction unique — en une
petite application décentralisée multi-acteurs représentative d'un cas
d'usage réel : trois rôles distincts (propriétaire, adoptant,
vétérinaire) interagissent avec un contrat Solidity 0.8.21 à travers
des transactions propres, chacune tracée par un événement dédié. La
chaîne complète (Ganache → Truffle compile/migrate/test → front-end
web3.js/MetaMask) a été exécutée de bout en bout en local, avec 26 tests
automatisés couvrant aussi bien les chemins de succès que les cas
d'échec attendus (paiement insuffisant, appel réservé à un rôle par un
tiers non autorisé, adoption d'un animal déjà pris, ID invalide). Le
projet reste volontairement simple sur certains points (pas de
remboursement, un seul vétérinaire, images hors chaîne) afin de rester
dans le périmètre d'un mini-projet universitaire, tout en documentant la
voie vers une version de production (testnet Sepolia, IPFS, rollup L2).

---

*Document rédigé pour le mini-projet DApp PetShop — décembre 2025.*
