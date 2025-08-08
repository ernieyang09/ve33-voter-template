import { container } from "tsyringe";

import { ethers } from "ethers";

export class ProviderService {
  constructor() {}

  static create(rpcUrl: string) {
    if (!rpcUrl) {
      throw new Error("RPC URL is required");
    }

    let provider: ethers.JsonRpcProvider | ethers.WebSocketProvider;
    if (rpcUrl.startsWith("http")) {
      provider = new ethers.JsonRpcProvider(rpcUrl);
    } else if (rpcUrl.startsWith("ws")) {
      provider = new ethers.WebSocketProvider(rpcUrl);
    } else {
      throw new Error(
        "Unsupported RPC URL format. Must start with 'http' or 'ws'"
      );
    }
    container.register("Provider", {
      useValue: provider,
    });
  }
}
