import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const deployed = await hre.deployments.deploy("HushfarmGame", { from: deployer, log: true });
  console.log(`HushfarmGame contract: `, deployed.address);
};
export default func;
func.id = "deploy_hushfarmGame"; // id required to prevent reexecution
func.tags = ["HushfarmGame"];
