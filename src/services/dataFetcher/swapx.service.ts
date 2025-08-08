import fs from "fs";
import { inject, singleton } from "tsyringe";
import { ethers, formatEther } from "ethers";
import { VeNFT__factory, Voter__factory } from "@/contracts/factories/swapx";
import { VeNFT } from "@/contracts/swapx/VeNFT";
import { Voter } from "@/contracts/swapx/Voter";
import {
  bribesOriginal,
  IConfigManagerService,
  IDataFetcherService,
  ILoggerService,
  Pool,
} from "@/interfaces";

interface AssetRaw {
  data: {
    tokens: {
      derivedNative: string;
      id: string;
      symbol: string;
      name: string;
      __typename: string;
    }[];
    bundle: {
      id: string;
      nativePriceUSD: string;
      __typename: string;
    };
  };
}

interface GaugeRaw {
  id: string;
  pool: {
    id: string;
    token0: {
      id: string;
      symbol: string;
      __typename: "Token";
    };
    token1: {
      id: string;
      symbol: string;
      __typename: "Token";
    };
    protocol: string;
    stable: boolean;
    __typename: "V2Pool";
  };
  ichiVault: {
    id: string;
    depositToken: {
      id: string;
      symbol: string;
      __typename: "Token";
    };
    scarceToken: {
      id: string;
      symbol: string;
      __typename: "Token";
    };
    __typename: "IchiVault";
  };
  rewardTokens: Array<{
    isInternal: boolean;
    bribe: {
      id: string;
      rewardTokens: Array<{
        id: string;
        __typename: "RewardToken";
      }>;
      __typename: "Bribe";
    };
    rewardsPerTimestamp: Array<{
      totalReward: string;
      __typename: "RewardPerTokenPerTimestamp";
    }>;
    rewardToken: {
      id: string;
      symbol: string;
      decimals: string;
      __typename: "Token";
    };
    __typename: "RewardToken";
  }>;
  totalVotes: string;
  __typename: "Gauge";
}

@singleton()
export class SwapXDataFetcherService implements IDataFetcherService {
  public assetMap: Record<string, { symbol: string; price: number }> = {};
  public pools: Pool[] = [];
  public rewards: Record<string, number> = {};
  private folder: string;
  public veNFT: VeNFT;
  public voter: Voter;
  constructor(
    @inject("Logger") private logger: ILoggerService,
    @inject("ConfigManager") private configManager: IConfigManagerService,
    @inject("Provider") private provider: ethers.JsonRpcApiProvider,
    @inject("ROOT_FOLDER") private ROOT_FOLDER: string
  ) {
    this.folder = `${ROOT_FOLDER}classified/${this.configManager.args.configName}`;
    this.logger.debug("SwapXDataFetcherService initialized");
    this.veNFT = VeNFT__factory.connect(
      this.configManager.config.veNFTAddr,
      this.provider
    );
    this.voter = Voter__factory.connect(
      this.configManager.config.voterAddr,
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

  async fetch(): Promise<void> {
    const [assetMap, pools] = await Promise.all([
      this.fetchAssetMap(),
      this.fetchPoolMap(),
    ]);

    this.assetMap = assetMap.reduce(
      (acc, asset) => {
        acc[asset.address] = {
          symbol: asset.symbol,
          price: asset.price,
        };

        return acc;
      },
      {} as Record<string, { symbol: string; price: number }>
    );

    this.pools = pools
      .map(({ pool, ichiVault, rewardTokens, totalVotes }) => {
        let symbol, type, poolAddress;
        if (pool) {
          symbol = `${pool.token0.symbol}/${pool.token1.symbol}`;
          type = pool.stable ? "Stable" : "Volatile";
          poolAddress = pool.id;
        } else if (ichiVault) {
          symbol = `${ichiVault.depositToken.symbol}/${ichiVault.scarceToken.symbol}`;
          type = "ICHI";
          poolAddress = ichiVault.id;
        }

        const fees =
          rewardTokens
            ?.filter(
              token =>
                token.rewardsPerTimestamp?.some(
                  reward => reward.totalReward !== "0"
                ) && token.isInternal === true
            )
            .map(token => ({
              address: token.rewardToken.id,
              amount:
                token.rewardsPerTimestamp.reduce(
                  (sum, reward) => sum + parseFloat(reward.totalReward || "0"),
                  0
                ) /
                10 ** Number(token.rewardToken.decimals),
            })) || [];

        const bribes =
          rewardTokens
            ?.filter(
              token =>
                token.rewardsPerTimestamp?.some(
                  reward => reward.totalReward !== "0"
                ) && token.isInternal === false
            )
            .map(token => ({
              address: token.rewardToken.id,
              amount:
                token.rewardsPerTimestamp.reduce(
                  (sum, reward) => sum + parseFloat(reward.totalReward || "0"),
                  0
                ) /
                10 ** Number(token.rewardToken.decimals),
            })) || [];

        const bribesOriginal = {
          fee: fees,
          bribe: bribes.length ? bribes : null,
        };

        return {
          symbol: `${symbol} ${type}`,
          voteApr: 0,
          vote: totalVotes === "0" ? 1 : parseFloat(totalVotes) / 1e18,
          address: poolAddress!,
          bribesOriginal,
          bribes: [
            ...new Set(
              (bribesOriginal
                ? [
                    ...(bribesOriginal.bribe || []),
                    ...(bribesOriginal.fee || []),
                  ]
                : []
              ).map(b => {
                return this.assetMap[b.address.toLowerCase()]?.symbol;
              })
            ),
          ],
          bribeUsd: this.#calculateBribes(bribesOriginal),
          maxPoolP: 0,
        };
      })
      .filter(p => p.bribeUsd > 5);
  }

  // async fetchVeNFT(): Promise<VeNFTVote[]> {}

  async fetchAssetMap() {
    const { assetsUrl } = this.configManager.config;
    const res = (await fetch(assetsUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "*/*",
        origin: "https://swapx.fi",
        referer: "https://swapx.fi/",
      },
      body: JSON.stringify({
        operationName: "Query",
        variables: {},
        query: `query Query {
          tokens(first: 1000) {
            derivedNative
            id
            symbol
            name
            __typename
          }
          bundle(id: "1") {
            id 
            nativePriceUSD
            __typename
          }
        }`,
      }),
    }).then(r => r.json())) as AssetRaw;

    const bundle = res.data.bundle;
    const nativePrice = parseFloat(bundle.nativePriceUSD);

    const data = res.data.tokens.map(token => {
      const derivedNative = parseFloat(token.derivedNative);
      return {
        name: token.name,
        symbol: token.symbol,
        address: token.id.toLowerCase(),
        price: nativePrice * derivedNative,
      };
    });

    fs.writeFileSync(`${this.folder}/.cacheAssets`, JSON.stringify(data));
    return data;
  }

  async fetchPoolMap() {
    const { poolsUrl } = this.configManager.config;

    // Calculate next Thursday based on UTC time
    const today = new Date();
    const currentUTCDay = today.getUTCDay();
    const daysUntilThursday = (4 - currentUTCDay + 7) % 7;

    // Create date for next Thursday in UTC
    const nextThursday = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() + daysUntilThursday,
        0,
        0,
        0,
        0
      )
    );

    const query = {
      operationName: "VotingInitVote",
      variables: {
        userAddress: this.configManager.env.WALLET_ADDR,
        nextEpochTimestamp: Math.floor(nextThursday.getTime() / 1000),
        isConnected: true,
      },
      query: `query VotingInitVote($userAddress: ID, $nextEpochTimestamp: BigInt!, $isConnected: Boolean!) {
        gauges(first: 1000, where: {isAlive: true}) {
          id
          pool {
            id
            token0 {
              id
              symbol
              __typename
            }
            token1 {
              id 
              symbol
              __typename
            }
            protocol
            ... on V2Pool {
              stable
              __typename
            }
            __typename
          }
          ichiVault {
            id
            depositToken {
              id
              symbol
              __typename
            }
            scarceToken {
              id
              symbol
              __typename
            }
            __typename
          }
          votes(where: {user_: {id: $userAddress}, epochTimestamp: $nextEpochTimestamp}) {
            votes
            token {
              id
              __typename
            }
            __typename
          }
          rewardTokens {
            isInternal
            bribe {
              id
              rewardTokens {
                id
                __typename
              }
              __typename
            }
            rewardsPerTimestamp(where: {timestamp: $nextEpochTimestamp}) {
              totalReward
              __typename
            }
            rewardToken {
              id
              symbol
              decimals
              __typename
            }
            __typename
          }
          totalVotes
          __typename
        }
        user(id: $userAddress) @include(if: $isConnected) {
          id
          totalLockedAmount
          usedVotingPower
          votingtokens {
            id
            lockAmount
            votesUsed
            epochStartTimestamp
            expirationTimestamp
            __typename
          }
          votes(where: {epochTimestamp: $nextEpochTimestamp}) {
            votes
            __typename
          }
          __typename
        }
      }`,
    };

    const res = (await fetch(poolsUrl!, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "*/*",
        Origin: "https://swapx.fi",
        Referer: "https://swapx.fi/",
      },
      body: JSON.stringify(query),
    }).then(r => r.json())) as {
      data: {
        gauges: GaugeRaw[];
      };
    };

    fs.writeFileSync(
      `${this.folder}/.cachePools`,
      JSON.stringify(res.data.gauges)
    );
    return res.data.gauges;
  }
}
