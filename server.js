"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const host = "127.0.0.1";
const port = 8000;
const root = __dirname;
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png"
};

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, `http://${host}`).pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  const candidate = path.resolve(root, `.${pathname}`);
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.stat(candidate, (statError, stats) => {
    // Unknown paths, including a pasted /** suffix, return the game page.
    const filePath = !statError && stats.isFile() ? candidate : path.join(root, "index.html");
    fs.readFile(filePath, (readError, content) => {
      if (readError) {
        response.writeHead(500);
        response.end("Unable to read the game page");
        return;
      }
      response.writeHead(200, {
        "Cache-Control": "no-cache",
        "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream"
      });
      response.end(content);
    });
  });
});

server.on("error", (error) => {
  console.error(`Could not start Jackpot Club on ${host}:${port}: ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`Jackpot Club is available at http://localhost:${port}/`);
});
