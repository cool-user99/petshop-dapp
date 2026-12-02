# PetShop DApp — Suivi d'adoption d'animaux sur Ethereum

Mini-projet universitaire — Développement d'applications décentralisées (DApps),
5e année cycle ingénieur, Cloud Computing & Réseaux, EPI Digital School, Sousse.

Basé sur le tutoriel officiel Truffle *Ethereum Pet Shop*
([archive.trufflesuite.com/guides/pet-shop](https://archive.trufflesuite.com/guides/pet-shop/))
et sur [msharekh/tracking-system-pet-shop](https://github.com/msharekh/tracking-system-pet-shop),
modernisé (Solidity ^0.8.21) et enrichi avec trois acteurs distincts
(propriétaire, adoptant, vétérinaire). Voir [docs/rapport.md](docs/rapport.md)
pour le rapport complet et [docs/presentation.pptx](docs/presentation.pptx)
pour la présentation.

## Fonctionnalités

- **Propriétaire du pet shop** : lister un animal (`addPet`), le retirer
  (`removePet`), confirmer une adoption (`confirmAdoption`), retirer les
  fonds collectés (`withdraw`), nommer le vétérinaire (`setVet`).
- **Adoptant** : demander l'adoption d'un animal en payant les frais en ETH
  (`adopt`, fonction `payable`).
- **Vétérinaire** : enregistrer un contrôle sanitaire (`recordHealthCheck`).
- Historique et état 100% on-chain, interface web (HTML/Bootstrap/jQuery/web3.js),
  connexion MetaMask.

## Prérequis

| Outil | Version utilisée dans ce projet |
|---|---|
| Node.js | v22.17.0 |
| npm | 10.9.2 |
| Truffle | v5.11.5 |
| Ganache | v7.9.1 (via `npx ganache`) |
| Solidity | 0.8.21 (solc-js) |
| Navigateur + MetaMask | dernière version |

> Node 22 est plus récent que ce que Truffle cible officiellement : des
> *warnings* de dépréciation npm apparaissent à l'installation et Ganache
> affiche un avertissement sur le module natif `µWS` (il bascule
> automatiquement sur une implémentation JS pure, sans impact fonctionnel).
> Aucune de ces alertes n'a empêché le projet de fonctionner — voir la
> section Dépannage.

## Installation

```bash
git clone <ce-repo>
cd mini-projet
npm install
```

## Lancement (environnement local complet)

Ouvrez **trois terminaux** séparés.

**Terminal 1 — Blockchain locale Ganache (port 7545)**

```bash
npx ganache --port 7545 --deterministic --wallet.totalAccounts 10
```

Gardez ce terminal ouvert. Notez le premier compte (`accounts[0]`) : c'est
le **propriétaire** du contrat (celui qui exécute la migration). Le second
compte (`accounts[1]`) est nommé **vétérinaire par défaut** par le script
de migration.

**Terminal 2 — Compilation, migration et tests**

```bash
npx truffle compile
npx truffle migrate --network development
npx truffle test --network development
```

La migration déploie `PetShop.sol` et le pré-remplit avec 16 animaux
(lus depuis `src/pets.json`). `truffle test` exécute les tests Solidity
(`test/TestAdoption.sol`) et JavaScript (`test/petshop.test.js`) : 26 tests
doivent passer.

**Terminal 3 — Serveur front-end**

```bash
npm run dev
```

Ouvre automatiquement `http://localhost:3000` dans le navigateur.
`bs-config.json` sert à la fois `src/` (le front-end) et
`build/contracts/` (l'ABI compilée) à la racine du serveur, ce qui permet
à `src/js/app.js` de charger `PetShop.json` par un simple `fetch`/`$.getJSON`
relatif.

## Configuration MetaMask

1. Installer l'extension MetaMask.
2. Ajouter un réseau personnalisé :
   - **Nom du réseau** : Ganache Local
   - **URL RPC** : `http://127.0.0.1:7545`
   - **ID de chaîne** : `1337`
   - **Symbole** : ETH
3. Importer au moins deux comptes Ganache via leur clé privée (affichée au
   démarrage de `ganache` dans le Terminal 1) :
   - le compte `accounts[0]` (propriétaire) pour tester le panneau admin ;
   - le compte `accounts[1]` (vétérinaire) pour tester le panneau vétérinaire ;
   - un troisième compte quelconque pour jouer le rôle d'adoptant.
4. Recharger la page du front-end après chaque changement de compte actif
   dans MetaMask (l'application se recharge automatiquement sur l'événement
   `accountsChanged`).

> ⚠️ Ce projet n'utilise **que** les comptes de test générés par Ganache.
> N'importez jamais une clé privée ou une phrase mnémonique d'un compte
> réel (mainnet) dans MetaMask pour ce TP.

## Réinitialiser l'état (redéployer à zéro)

```bash
npx truffle migrate --reset --network development
```

À faire chaque fois que Ganache est redémarré (son état est en mémoire et
disparaît à l'arrêt), sinon le front-end pointera vers une adresse de
contrat qui n'existe plus sur la nouvelle instance.

## Dépannage (erreurs courantes)

| Symptôme | Cause probable | Solution |
|---|---|---|
| MetaMask affiche **"Nonce trop élevé"** | MetaMask a mémorisé un nonce d'une session Ganache précédente (redémarrée depuis) | Dans MetaMask : Paramètres → Avancé → **Effacer les données d'activité de l'onglet** (reset account), uniquement sur le réseau Ganache local |
| Le front-end affiche **"le contrat n'est pas déployé sur ce réseau"** | `truffle migrate` n'a pas été exécuté sur l'instance Ganache actuelle, ou vous êtes sur le mauvais réseau dans MetaMask | Vérifier le réseau sélectionné dans MetaMask (chainId 1337), puis relancer `npx truffle migrate --reset --network development` |
| **"Réseau non détecté" / `window.ethereum` indéfini** | MetaMask n'est pas installé ou désactivé pour ce site | Installer/activer l'extension, autoriser le site, recharger la page |
| `npx ganache` affiche une erreur `µWS` / module natif introuvable | Incompatibilité binaire entre le module natif `uws` et la version de Node installée (fréquent sur Node très récent) | Sans impact : Ganache bascule automatiquement sur une implémentation JavaScript pure. Ignorer le message |
| `truffle compile` échoue en téléchargeant `solc` | Pas de connexion internet au premier lancement (le compilateur Solidity est téléchargé à la demande) | Vérifier la connexion internet ; le binaire est mis en cache localement après succès |
| Transaction qui reste "en attente" indéfiniment dans MetaMask | Le compte MetaMask actif ne correspond à aucun compte financé sur Ganache | Importer un compte depuis la liste affichée par `ganache` au démarrage |
| `Error: Returned error: insufficient funds for gas` lors d'un `adopt` | Le compte adoptant n'a pas assez d'ETH de test, ou les frais d'adoption affichés ne correspondent plus à ceux on-chain | Vérifier le solde du compte dans MetaMask ; redémarrer depuis une migration propre |

## Structure du projet

```
mini-projet/
├── contracts/            # Contrats Solidity (PetShop.sol, Migrations.sol)
├── migrations/           # Scripts de déploiement Truffle
├── test/                 # Tests Solidity (TestAdoption.sol) et JS (petshop.test.js)
├── src/                  # Front-end (HTML/CSS/JS, pets.json, images placeholder)
├── docs/                 # Rapport (rapport.md / rapport.pdf), presentation.pptx, screenshots
├── truffle-config.js     # Configuration Truffle (réseau development -> Ganache :7545)
├── bs-config.json        # Configuration lite-server (sert src/ + build/contracts/)
└── package.json
```

## Déploiement sur un testnet public (Sepolia)

Voir la section dédiée du rapport ([docs/rapport.md](docs/rapport.md), point 5)
pour la procédure complète (configuration `@truffle/hdwallet-provider`, clé
API Infura/Alchemy, financement du compte via un faucet, `truffle migrate
--network sepolia`). Cette étape est documentée mais **non exécutée** dans
ce projet universitaire : seul le réseau local Ganache a été utilisé pour
les tests et la démonstration.
