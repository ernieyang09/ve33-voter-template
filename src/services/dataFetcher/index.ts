import { container } from "tsyringe";
import { BlackholeDataFetcherService } from "./blackhole.service";
import { SwapXDataFetcherService } from "./swapx.service";

export const createDataFetcherService = (configName: string) => {
  container.register("DataFetcher", {
    useFactory: () => {
      switch (configName) {
        case "blackhole":
          return container.resolve(BlackholeDataFetcherService);
        case "swapx":
          return container.resolve(SwapXDataFetcherService);
        default:
          throw new Error(`DataFetcherService ${configName} not found`);
      }
    },
  });
};
