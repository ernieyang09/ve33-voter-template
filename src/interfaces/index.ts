import { AddressLike } from "ethers";

export interface VeNFTVote {
  id: bigint;
  amount: bigint;
  votes: {
    pair: string;
    weight: bigint;
  }[];
  vote_ts: bigint;
}

export interface bribesOriginal {
  bribe:
    | {
        address: string;
        amount: number;
      }[]
    | null;
  fee:
    | {
        address: string;
        amount: number;
      }[]
    | null;
}

export interface Pool {
  symbol: string;
  voteApr: number;
  vote: number;
  address: string;
  bribesOriginal: bribesOriginal;
  bribes: string[];
  bribeUsd: number;
  maxPoolP: number;
}

export interface Asset {
  symbol: string;
  price: number;
}

export interface ExecPair {
  address: string;
  p: number;
}

// export type AnalyticRow = [
//   string,
//   number,
//   number,
//   string[],
//   number | "",
//   number | "",
//   number | "",
//   number | "",
// ];

export interface CommandLineArgs {
  configName: string;
  debug: boolean;
}

export interface Config {
  assetsUrl: string;
  poolsUrl?: string;
  baseTokenAddr: string;
  rpc: string;
  multiAddr?: string;
  voterAddr: string;
  veNFTAddr: string;
  classifiedFolder: string;
  minimumReward: number;
}

export interface ILoggerService {
  info(message: string, data?: Record<string, any>): void;
  error(message: string, error?: Error): void;
  warn(message: string, data?: Record<string, any>): void;
  debug(message: string, data?: Record<string, any>): void;
  time(label: string): void;
  timeEnd(label: string): void;
}

export interface IDataFetcherService {
  assetMap: Record<string, Asset>; // usd price
  pools: Pool[];
  // rewards: Record<string, number>;
  veNFT: unknown;
  // fetchVeNFT(): Promise<VeNFTVote[]>;
  fetch(): Promise<void>;
  // fetchRealTimeVote(): Promise<void>;
}

export interface IConfigManagerService {
  config: Config;
  args: CommandLineArgs;
  initialize(): Promise<void>;
  env: {
    WALLET_PRIVATE_KEY: string;
    WALLET_ADDR: string;
  };
}

export interface IVoterService {
  vote(nftId: bigint, exec: ExecPair[]): Promise<void>;
}

export interface IWalletService {
  send(addr: AddressLike, data: string): Promise<void>;
}
