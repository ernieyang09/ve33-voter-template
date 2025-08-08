import { container } from "tsyringe";
import { BlackholeVoterService } from "./blackhole.service";
import { SwapXVoterService } from "./swapx.service";

export const createVoteService = (configName: string) => {
  container.register("Voter", {
    useFactory: () => {
      switch (configName) {
        case "blackhole":
          return container.resolve(BlackholeVoterService);
        case "swapx":
          return container.resolve(SwapXVoterService);
        default:
          throw new Error(`VoterService ${configName} not found`);
      }
    },
  });
};
