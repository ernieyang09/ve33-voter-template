import { inject, singleton, container } from "tsyringe";
import { AddressLike, ethers } from "ethers";
import {
  IConfigManagerService,
  ILoggerService,
  IWalletService,
} from "@/interfaces";

@singleton()
export class WalletService implements IWalletService {
  private wallet: ethers.Wallet;
  constructor(
    @inject("Logger") private logger: ILoggerService,
    @inject("ConfigManager") private configManager: IConfigManagerService
  ) {
    this.logger.debug("WalletService constructor");
    this.wallet = new ethers.Wallet(this.configManager.env.WALLET_PRIVATE_KEY);
  }

  connect() {
    const provider = container.resolve<ethers.JsonRpcApiProvider>("Provider");
    return this.wallet.connect(provider);
  }

  async send(addr: AddressLike, data: string) {
    this.wallet = this.connect();
    if (!this.wallet.provider) {
      throw new Error("Provider not found");
    }
    const nonce = await this.wallet.getNonce();
    const gasPrice = (await this.wallet.provider.getFeeData()).gasPrice;

    const txRequest = {
      to: addr,
      data,
      nonce,
      gasPrice,
      from: await this.wallet.getAddress(),
    };

    const estimatedGasLimit = await this.wallet.provider.estimateGas(txRequest);
    const chainId = (await this.wallet.provider.getNetwork()).chainId;

    const rawTransaction = {
      ...txRequest,
      gasLimit: estimatedGasLimit,
      chainId,
    };

    this.logger.debug("Sending transaction...");
    const txResponse = await this.wallet.sendTransaction(rawTransaction);
    this.logger.debug(`Transaction sent. Hash: ${txResponse.hash}`);

    // Optional: wait for confirmation
    const receipt = await txResponse.wait();
    this.logger.debug(
      `Transaction confirmed in block: ${receipt?.blockNumber}`
    );
  }
}
