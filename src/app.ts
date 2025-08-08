import { container, inject, singleton } from "tsyringe";

import {
  CommandLineArgs,
  IConfigManagerService,
  IDataFetcherService,
  ILoggerService,
} from "@/interfaces";

@singleton()
export class App {
  constructor(
    @inject("Logger") private logger: ILoggerService,
    @inject("ConfigManager") private configManager: IConfigManagerService,
    @inject("CommandLineArgs") private args: CommandLineArgs
  ) {}

  async start(): Promise<void> {
    this.logger.info("Starting application...");
    await this.configManager.initialize();

    const dataFetcher = container.resolve<IDataFetcherService>("DataFetcher");

    this.logger.time("fetch");
    const [_] = await Promise.all([dataFetcher.fetch()]);

    this.logger.timeEnd("fetch");

    console.log(dataFetcher.assetMap);
    console.log(dataFetcher.pools);

    // this.optimizer.setData({
    //   pools: dataFetcher.pools,
    //   assetMap: dataFetcher.assetMap,
    //   voteAmount,
    // });

    // const { exec } =
    //   await this.optimizer.generateVotingPairs({
    //     nfts,
    //   });

    //   const currentDateTime = () =>
    //     new Date().toLocaleString().replace(",", "");
    //   this.logger.info(`${currentDateTime()} exec`);
    //   const voter = container.resolve<IVoterService>("Voter");
    //   voter.vote(nft.id, exec);
    //   this.logger.info(`${currentDateTime()} done`);
  }

  async stop(): Promise<void> {
    this.logger.info("Stopping application...");
  }
}
