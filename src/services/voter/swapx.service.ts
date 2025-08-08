import { inject, singleton } from "tsyringe";
import { Voter__factory } from "@/contracts/factories/swapx/Voter__factory";
import {
  ExecPair,
  IConfigManagerService,
  ILoggerService,
  IWalletService,
} from "@/interfaces";

@singleton()
export class SwapXVoterService {
  private voter;
  constructor(
    @inject("Logger") private logger: ILoggerService,
    @inject("ConfigManager") private configManager: IConfigManagerService,
    @inject("Wallet") private wallet: IWalletService
  ) {
    this.voter = Voter__factory.createInterface();
  }

  async vote(nftId: number, exec: ExecPair[]): Promise<void> {
    this.logger.debug(`vote ${exec}`);

    const payload = this.voter.encodeFunctionData("vote", [
      nftId,
      exec.map(e => e.address),
      exec.map(e => e.p),
    ]);

    await this.wallet.send(this.configManager.config.voterAddr, payload);
  }
}
