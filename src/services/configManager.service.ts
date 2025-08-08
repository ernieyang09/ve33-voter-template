import { inject, singleton } from "tsyringe";

import dotenv from "dotenv";
import {
  Config,
  IConfigManagerService,
  CommandLineArgs,
  ILoggerService,
} from "@/interfaces";

import { createDataFetcherService } from "./dataFetcher";
import { ProviderService } from "./provider.service";
import { createVoteService } from "./voter";

@singleton()
export class ConfigManagerService implements IConfigManagerService {
  public config!: Config;
  public env: {
    WALLET_PRIVATE_KEY: string;
    WALLET_ADDR: string;
  };

  constructor(
    @inject("Logger") private logger: ILoggerService,
    @inject("CommandLineArgs") public args: CommandLineArgs
  ) {
    dotenv.config();
    this.env = {
      WALLET_PRIVATE_KEY: process.env.WALLET_PRIVATE_KEY!,
      WALLET_ADDR: process.env.WALLET_ADDR!,
    };
  }

  public async initialize(): Promise<void> {
    const config = (await import(`../configs/${this.args.configName}`)).default;

    if (!config) {
      throw new Error("Config is required");
    }

    this.config = config;

    this.logger.debug("Config loaded successfully", {
      config: this.config,
      args: this.args,
      env: this.env,
    });

    ProviderService.create(this.config.rpc);
    createDataFetcherService(this.args.configName);
    createVoteService(this.args.configName);
  }
}
