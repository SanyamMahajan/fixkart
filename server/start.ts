// Production entry point (built to build/server.mjs by `npm run build`, run by `npm start`).
// Sets production mode before the server and Express load, then starts the server.
process.env.NODE_ENV ??= "production";
await import("./index");
export {};
