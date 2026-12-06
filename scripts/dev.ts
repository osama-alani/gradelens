const server = Bun.spawn(["bun", "run", "--cwd", "server", "dev"], {
  stdout: "inherit",
  stderr: "inherit",
  stdin: "inherit",
});

const client = Bun.spawn(["bun", "run", "--cwd", "client", "dev"], {
  stdout: "inherit",
  stderr: "inherit",
  stdin: "inherit",
});

function shutdown() {
  server.kill();
  client.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await Promise.race([server.exited, client.exited]);
shutdown();
