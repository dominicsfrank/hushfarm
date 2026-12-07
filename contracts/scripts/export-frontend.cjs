// Copy the Sepolia deployment (addresses + ABIs) into the frontend: node scripts/export-frontend.cjs
const fs = require("fs");
const path = require("path");
const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, `../deployments/sepolia/${name}.json`), "utf8"));
const d = read("HushfarmGame");
const g = read("HushfarmGold");
// resident test farms for versus play (scripts/residents.ts), if they were set up for this deployment
const residentsFile = path.join(__dirname, "../deployments/sepolia/residents.json");
const r = fs.existsSync(residentsFile) ? JSON.parse(fs.readFileSync(residentsFile, "utf8")) : null;
const residents = r && r.game === d.address ? r.residents : [];
const out = {
  chainId: 11155111,
  address: d.address,
  deployBlock: d.receipt.blockNumber,
  // the life shop's till for cUSDT payments (a test address)
  deployer: d.receipt.from,
  abi: d.abi,
  gold: { address: g.address, abi: g.abi },
  residents,
};
const file = path.join(__dirname, "../../frontend/src/web3/deployment.json");
fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(
  `wrote ${path.relative(process.cwd(), file)}: HushfarmGame ${d.address}, cGOLD ${g.address}, ${residents.length} residents`,
);
