import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const deployed = await hre.deployments.deploy("HushfarmGame", { from: deployer, log: true });
  console.log(`HushfarmGame contract: `, deployed.address);

  // the game deploys its own cGOLD token: record it so the frontend and tests can find it
  const game = await hre.ethers.getContractAt("HushfarmGame", deployed.address);
  const gold = await game.gold();
  const artifact = await hre.deployments.getArtifact("HushfarmGold");
  await hre.deployments.save("HushfarmGold", { address: gold, abi: artifact.abi });
  console.log(`HushfarmGold (cGOLD):  `, gold);
};
export default func;
func.id = "deploy_hushfarmGame"; // id required to prevent reexecution
func.tags = ["HushfarmGame"];
