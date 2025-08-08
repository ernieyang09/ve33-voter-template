import "reflect-metadata";
import { container, Lifecycle } from "tsyringe";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";
import { App } from "./app";
import { CommandLineArgs } from "./interfaces";
import { ConfigManagerService } from "./services/configManager.service";
import { LoggerService } from "./services/logger.service";
import { WalletService } from "./services/wallet.service";

// Override JSON.stringify to handle BigInt globally
JSON.stringify = (function (originalStringify) {
  return function (value, replacer, space) {
    return originalStringify(
      value,
      (key, value) =>
        typeof value === "bigint" ? `${value.toString()}n` : value,
      space
    );
  };
})(JSON.stringify);

// Override JSON.parse to handle BigInt globally
JSON.parse = (function (originalParse) {
  return function (text, reviver) {
    return originalParse(text, (key, value) =>
      typeof value === "string" && /^-?\d+n$/.test(value)
        ? BigInt(value.slice(0, -1))
        : value
    );
  };
})(JSON.parse);

let ROOT_FOLDER = new URL("..", import.meta.url).pathname;

if (ROOT_FOLDER.startsWith("/C:")) {
  ROOT_FOLDER = ROOT_FOLDER.slice(1);
}
container.register("ROOT_FOLDER", {
  useValue: ROOT_FOLDER,
});

const argv = yargs(hideBin(process.argv))
  .options({
    configName: {
      demandOption: true,
      alias: "c",
      describe: "Config file name (required)",
      type: "string",
    },
    debug: {
      describe: "Enable debug mode",
      type: "boolean",
      default: false,
    },
  })
  .help()
  .alias("help", "h")
  .parseSync();

container.register<CommandLineArgs>("CommandLineArgs", {
  useValue: {
    configName: argv.configName,
    debug: argv.debug,
  },
});

// Register services with the container using tokens
container.register(
  "Logger",
  {
    useClass: LoggerService,
  },
  {
    lifecycle: Lifecycle.Singleton,
  }
);

container.register(
  "ConfigManager",
  {
    useClass: ConfigManagerService,
  },
  {
    lifecycle: Lifecycle.Singleton,
  }
);

// container.register("Optimizer", {
//   useClass: OptimizerService,
// });

container.register(
  "Wallet",
  {
    useClass: WalletService,
  },
  {
    lifecycle: Lifecycle.Singleton,
  }
);

const app = container.resolve(App);

app.start();
