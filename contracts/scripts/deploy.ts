import { ethers, artifacts } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
    const signers = await ethers.getSigners();
    if (signers.length === 0) {
        console.error("❌ Error: No signers found!");
        console.error("Please check your .env file in the contracts directory.");
        console.error("Make sure PRIVATE_KEY is set and is at least 64 characters long.");

        // Debug info
        const key = process.env.PRIVATE_KEY;
        console.log("Debug: PRIVATE_KEY length is:", key ? key.length : "undefined");
        process.exit(1);
    }

    const deployer = signers[0];
    console.log("Deploying contracts with the account:", deployer.address);

    const miniLottery = await ethers.deployContract("MiniLottery");
    await miniLottery.waitForDeployment();

    console.log(`MiniLottery deployed to ${miniLottery.target}`);
    console.log(`Owner: ${deployer.address}`);

    // Save deployment info to frontend/abi
    const abiDir = path.join(__dirname, "../../frontend/src/abi");
    if (!fs.existsSync(abiDir)) {
        fs.mkdirSync(abiDir, { recursive: true });
    }

    const artifact = await artifacts.readArtifact("MiniLottery");

    const deploymentData = {
        address: miniLottery.target,
        abi: artifact.abi,
        owner: deployer.address
    };

    const abiFile = path.join(abiDir, "MiniLottery.json");
    fs.writeFileSync(abiFile, JSON.stringify(deploymentData, null, 2));
    console.log(`Deployment data saved to ${abiFile}`);
}

// We recommend this pattern to be able to use async/await everywhere
// and properly handle errors.
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
