import fs from "fs";
import { inject, singleton } from "tsyringe";
import { ethers, formatEther, formatUnits } from "ethers";
import BigNumber from "bignumber.js";
import { AlgebraPoolApi } from "@/contracts/blackhole/AlgebraPoolApi";
import { PairApiV2 } from "@/contracts/blackhole/PairApiV2";
import { PairFactory } from "@/contracts/blackhole/PairFactory";
import { VeNFT } from "@/contracts/blackhole/VeNFT";
import { AlgebraPoolApi__factory } from "@/contracts/factories/blackhole/AlgebraPoolApi__factory";
import { PairApiV2__factory } from "@/contracts/factories/blackhole/PairApiV2__factory";
import { PairFactory__factory } from "@/contracts/factories/blackhole/PairFactory__factory";
import { VeNFT__factory } from "@/contracts/factories/blackhole/VeNFT__factory";
import {
  bribesOriginal,
  IConfigManagerService,
  IDataFetcherService,
  ILoggerService,
  Pool,
} from "@/interfaces";

type AssetMapRaw = Record<
  string,
  {
    name: string;
    address: string;
    logo: string;
    decimal: number;
    ticker: string;
    category: string | null;
    cmc_id: string;
    existing_pair: string;
    usd_pricing: number;
    token_weight: number;
  }
>;

type PoolsRaw = {
  id: string;
  fee: string;
  token0: {
    id: string;
    symbol: string;
    name: string;
    decimals: string;
    derivedMatic: string;
    __typename: string;
  };
  token1: {
    id: string;
    symbol: string;
    name: string;
    decimals: string;
    derivedMatic: string;
    __typename: string;
  };
  sqrtPrice: string;
  liquidity: string;
  tick: string;
  tickSpacing: string;
  totalValueLockedToken0: string;
  totalValueLockedToken1: string;
  totalValueLockedUSD: string;
  volumeUSD: string;
  collectedFeesToken0: string;
  collectedFeesToken1: string;
  feesUSD: string;
  untrackedFeesUSD: string;
  token0Price: string;
  token1Price: string;
  deployer: string;
  __typename: string;
  poolDayData: {
    feesUSD: string;
    tvlUSD: string;
    volumeUSD: string;
    id: string;
    date: number;
    __typename: string;
  }[];
}[];

const gm = {
  tickSpacing_1: "0xDcFccf2e8c4EfBba9127B80eAc76c5A122125d29",
  tickSpacing_50: "0x58b05074D52D1a84D8FfDAddA3c1b652e8C56994",
  tickSpacing_100: "0xf9221dE143A0E57c324bF2a0f281e605e845D767",
  tickSpacing_200: "0x5D433A94A4a2aA8f9AA34D8D15692Dc2E9960584",
};

@singleton()
export class BlackholeDataFetcherService implements IDataFetcherService {
  public assetMap: Record<string, { symbol: string; price: number }> = {};
  public pools: Pool[] = [];
  public rewards: Record<string, number> = {};
  private folder: string;
  public veNFT: VeNFT;
  public algebraPoolApi: AlgebraPoolApi;
  public pairFactory: PairFactory;
  public pairApiV2: PairApiV2;

  constructor(
    @inject("Logger") private logger: ILoggerService,
    @inject("ConfigManager") private configManager: IConfigManagerService,
    @inject("Provider") private provider: ethers.JsonRpcApiProvider,
    @inject("ROOT_FOLDER") private ROOT_FOLDER: string
  ) {
    this.logger.debug("BlackholeDataFetcherService initialized");
    this.folder = `${ROOT_FOLDER}classified/${this.configManager.args.configName}`;
    this.veNFT = VeNFT__factory.connect(
      this.configManager.config.veNFTAddr,
      this.provider
    );
    this.algebraPoolApi = AlgebraPoolApi__factory.connect(
      "0x6cDC88fdd9695FcE81c3d09471feD66D0e5F8C3E",
      this.provider
    );
    this.pairFactory = PairFactory__factory.connect(
      "0xfE926062Fb99CA5653080d6C14fE945Ad68c265C",
      this.provider
    );
    this.pairApiV2 = PairApiV2__factory.connect(
      "0x3935f7E11E33e676b6108f6e86ab8578d8E32d43",
      this.provider
    );
  }

  #calculateBribes(bribes: bribesOriginal) {
    if (!bribes) {
      return 0;
    }
    const fee = [...(bribes.bribe || []), ...(bribes.fee || [])].reduce(
      (s, b) => {
        const asset = this.assetMap[b.address.toLowerCase()];
        if (!asset) {
          return s;
        }
        if (!this.rewards[b.address.toLowerCase()]) {
          this.rewards[b.address.toLowerCase()] = 0;
        }
        this.rewards[b.address.toLowerCase()] += Number(b.amount);
        return s + Number(b.amount) * Number(asset.price);
      },
      0
    );
    return parseFloat(fee.toFixed(2));
  }

  async fetch() {
    const [assetMap, pools] = await Promise.all([
      this.fetchAssetMap(),
      this.fetchPoolMap(),
    ]);

    this.assetMap = Object.values(assetMap).reduce(
      (acc, asset) => {
        acc[asset.address.toLowerCase()] = {
          symbol: asset.ticker,
          price: asset.usd_pricing,
        };
        return acc;
      },
      {} as Record<string, { symbol: string; price: number }>
    );

    this.pools = pools.map(p => {
      const bribeUsd = this.#calculateBribes(p.bribesOriginal);
      return {
        ...p,
        bribes: [
          ...new Set(
            (p.bribesOriginal
              ? [
                  ...(p.bribesOriginal.bribe || []),
                  ...(p.bribesOriginal.fee || []),
                ]
              : []
            ).map(b => {
              return this.assetMap[b.address.toLowerCase()]?.symbol;
            })
          ),
        ],
        bribeUsd,
        voteApr: new BigNumber(bribeUsd)
          .div(p.vote)
          .div(
            this.assetMap["0xcd94a87696fac69edae3a70fe5725307ae1c43f6"].price
          )
          .multipliedBy(5200)
          .toNumber(),
      };
    });
  }

  async fetchAssetMap() {
    const { assetsUrl } = this.configManager.config;
    const res = await fetch(assetsUrl).then(r => r.json());
    fs.writeFileSync(`${this.folder}/.cacheAssets`, JSON.stringify(res));

    return res as AssetMapRaw;
  }

  async fetchPoolMapFromUrl() {
    const res = (await fetch(this.configManager.config.poolsUrl!, {
      headers: {
        "cache-control": "no-cache",
        "content-type": "application/json",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "cross-site",
      },
      referrer: "https://blackhole.xyz/",
      body: '{"operationName":"PoolsList","variables":{},"query":"query PoolsList {\\n  pools {\\n    ...PoolFields\\n    poolDayData(first: 1, orderBy: date, orderDirection: desc) {\\n      ...PoolDayDataFields\\n      __typename\\n    }\\n    __typename\\n  }\\n}\\n\\nfragment PoolFields on Pool {\\n  id\\n  fee\\n  token0 {\\n    ...TokenFields\\n    __typename\\n  }\\n  token1 {\\n    ...TokenFields\\n    __typename\\n  }\\n  sqrtPrice\\n  liquidity\\n  tick\\n  tickSpacing\\n  totalValueLockedToken0\\n  totalValueLockedToken1\\n  totalValueLockedUSD\\n  volumeUSD\\n  collectedFeesToken0\\n  collectedFeesToken1\\n  feesUSD\\n  untrackedFeesUSD\\n  token0Price\\n  token1Price\\n  deployer\\n  __typename\\n}\\n\\nfragment TokenFields on Token {\\n  id\\n  symbol\\n  name\\n  decimals\\n  derivedMatic\\n  __typename\\n}\\n\\nfragment PoolDayDataFields on PoolDayData {\\n  feesUSD\\n  tvlUSD\\n  volumeUSD\\n  id\\n  date\\n  __typename\\n}"}',
      method: "POST",
      mode: "cors",
      credentials: "omit",
    }).then(r => r.json())) as {
      data: {
        pools: PoolsRaw;
      };
    };

    const apiPools = await this.algebraPoolApi.getAllPoolInfo(
      res.data.pools
        .filter(p =>
          Object.values(gm).find(
            se => se.toLocaleLowerCase() === p.deployer.toLocaleLowerCase()
          )
        )
        .map(p => p.id)
    );

    return apiPools.map(pool => {
      return {
        address: pool.pair_address,
        symbol: `${pool.token0_symbol}/${pool.token1_symbol} ${pool.tickSpacing > 1 ? "Concentrated Volatile" : "Concentrated Stable"}`,
        vote: parseFloat(formatEther(pool.votes)),
        bribesOriginal: {
          fee: pool.internal_bribes.tokens.map((tokenAddr, i) => ({
            address: tokenAddr,
            amount: parseFloat(
              formatUnits(
                pool.internal_bribes.amounts[i],
                pool.internal_bribes.decimals[i]
              )
            ),
          })),
          bribe: pool.external_bribes.tokens
            .map((tokenAddr, i) => ({
              address: tokenAddr,
              amount: parseFloat(
                formatUnits(
                  pool.external_bribes.amounts[i],
                  pool.external_bribes.decimals[i]
                )
              ),
            }))
            .filter(bribe => bribe.amount > 0),
        },
        maxPoolP: 100,
      };
    });
  }

  async fetchPoolMapFromContract() {
    const length = await this.pairFactory.allPairsLength();
    const BATCH = 23;

    const promises = [];
    for (let i = 0; i < length; i += BATCH) {
      promises.push(
        this.pairApiV2.getAllPair(this.configManager.env.WALLET_ADDR, BATCH, i)
      );
    }
    const batches = await Promise.all(promises);

    const contractPools = batches
      .flatMap(p => p.pairs)
      .map(p => ({
        address: p.pair_address,
        symbol: p.name,
        vote: parseFloat(formatEther(p.votes)),
        bribesOriginal: {
          fee: p.internal_bribes.tokens.map((tokenAddr, i) => ({
            address: tokenAddr,
            amount: parseFloat(
              formatUnits(
                p.internal_bribes.amounts[i],
                p.internal_bribes.decimals[i]
              )
            ),
          })),
          bribe: p.external_bribes.tokens
            .map((tokenAddr, i) => ({
              address: tokenAddr,
              amount: parseFloat(
                formatUnits(
                  p.external_bribes.amounts[i],
                  p.external_bribes.decimals[i]
                )
              ),
            }))
            .filter(bribe => bribe.amount > 0),
        },
        maxPoolP: 100,
      }))
      .filter(p => p.address !== "0x0000000000000000000000000000000000000000");
    return contractPools;
  }

  async fetchPoolMap() {
    const [apiPools, contractPools] = await Promise.all([
      this.fetchPoolMapFromUrl(),
      this.fetchPoolMapFromContract(),
    ]);

    const banPair = [
      "0xA02Ec3Ba8d17887567672b2CDCAF525534636Ea0",
      "0x6be0fa795883493BdC0FFf1eB7d13abe64079eC6",
      "0xFb1FA67315E484717ff3Cb653eDc7D608F6F7b2f",
      "0x5C2e48C07F27f6250E7a1709D12D01b6b92205Ba",
    ];

    const pools = [...apiPools, ...contractPools].filter(
      p =>
        !banPair.some(
          b =>
            p.address && p.address.toLocaleLowerCase() === b.toLocaleLowerCase()
        )
    );

    fs.writeFileSync(`${this.folder}/.cachePools`, JSON.stringify(pools));

    return pools;
  }

  // async fetchVeNFT(): Promise<VeNFTVote[]> {}
}
