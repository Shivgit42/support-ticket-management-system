import { createApp } from "./app";
import { readEnvironment } from "./config";
import { createDatabase } from "./db";
import { resendDelivery } from "./email/delivery";
import { createEmailWorker } from "./email/worker";

const environment = readEnvironment();
const database = createDatabase(environment.DATABASE_URL);
const emailWorker =
  environment.email && createEmailWorker(database, resendDelivery(environment.email.apiKey));
const server = createApp(database, environment, emailWorker?.wake).listen(
  environment.PORT,
  process.env.HOST ?? "127.0.0.1",
);

server.on("listening", () => {
  console.info(`Relay API listening on port ${environment.PORT}.`);
  emailWorker?.wake();
});
server.on("error", (error: NodeJS.ErrnoException) => {
  console.error("Unable to start the API.", error.code);
  process.exitCode = 1;
});

function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 10_000).unref();
  const stoppingEmail = emailWorker?.stop();
  server.close(async (error) => {
    try {
      await stoppingEmail;
      await database.$disconnect();
      process.exitCode = error ? 1 : 0;
    } catch {
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
  });
  server.closeIdleConnections();
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
