# Lossless Belle Isle package

Run from the game source folder with Node 22 or newer. Build with the project's usual production flags first. Pack only the public output, never a checkout or private source folder.

```sh
node scripts/belle-portable.mjs pack dist belle-portable
node scripts/belle-portable.mjs verify belle-portable
node scripts/belle-portable.mjs serve belle-portable 8302
```

Open [the local game](http://127.0.0.1:8302/). Keep the inventory and its objects together. The server verifies the package on startup. Leave the package unchanged while serving. The CLI listens only on loopback. A plain GitHub Pages upload cannot run this server. The ordinary build and release workflows are unchanged.

Each file retains its original URL. The inventory records its decoded SHA-256, size and stored object hash. The packer reuses exact gzip twins and identical objects. It uses gzip only when it saves more than 32 bytes and keeps explicit .gz resources in their native form. It verifies the gzip round trip and checks all stored objects.

Clients without HTTP gzip get the original data. Audio range requests use the original bytes. Revalidation uses an ETag for each representation. The inventory detects accidental damage. It does not authenticate a package from an untrusted publisher.
