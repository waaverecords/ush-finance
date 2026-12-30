# Ush Finance

A private personal finance app for one person in Canada. It runs only on their computer: an Electron app plus an MCP server.
README.md explains it to the user. This file is for whoever changes the code.

Electron, React, TypeScript, Tailwind 4, Base UI, Zustand, Tabler icons and encrypted SQLite.

## Commands

- `npm run dev` with live reload, `npm run demo` with made-up data, `npm start` with the real data.
- `npm run check` for formatting, types and Oxlint, `npm test` for tests (fake network, fake password store, temporary databases).
- `npm run dist` builds `dist/Ush-Finance-Setup.exe`. The user runs the installed app, so changes reach them only after installing again.
- `USH_FINANCE_HOME=<folder>` points the app at other data. Test on a copy, never on the real file.

## Layout

- `src/main/main.ts` starts Electron. `api.ts` handles app requests. `mcp/server.ts` runs separately with ELECTRON_RUN_AS_NODE=1.
- Keep business logic in the accounts, finance, pricing and settings folders. Shared infrastructure lives directly under `src/main`.
- Add a new numbered SQL file to `src/main/migrations/` for every schema change. Leave applied files intact. Use named bindings such as `:id` and `{ id }`.
- The desktop and MCP processes use the same password store. Never log or export the database key. Test upgrades with disposable data.
- Keep renderer pages and forms in feature folders. Follow `src/renderer/README.md` and `src/renderer/ui/README.md`. Each theme has one stylesheet in `src/renderer/themes`, imported by `style.css` and listed in `THEMES` in `api.ts`. The light and dark themes are chosen separately; the `theme` setting only says which one shows.
- Use neverthrow Result or ResultAsync for fallible operations. Handle errors at the caller and keep IPC replies serializable.

## What the user asked for

- Connect Desjardins (most of the money), Wealthsimple (stocks) and Coinbase (crypto). The retirement plan at work is optional.
- An MCP server that can query everything, so that LLMs can do estimates and strategies for net worth. The user had goals and the retirement plan removed.
- Values of car, TV, LEGO, Pokémon cards and furniture found and kept fresh by the app itself.
- One AI, the first available of: Claude Code subscription, Codex subscription, Ollama, a model the app downloads and runs. Local models must fit the graphics card.
- A sleek, professional glass look, light and dark, with Base UI. Everything that deletes uses the trash icon; X only closes. Themes get varied colors and names from money and from Ush itself (sleepy, "hush", the logo), never from another app.
- Opening the app must not contact Plaid. Only a refresh does. A test checks this.
- Never make them set up their keys and connections again.
- The user's country, the currency and other useful settings are taken into account.

## Design choices to keep in mind

- Nothing can move money. Coinbase keys that can trade or transfer are refused, and SnapTrade is asked for read access.
- Keys live in the computer's password store, never in files, the database or git. Real data is in `%USERPROFILE%\ush-finance-data` (older installs use `%USERPROFILE%\NetWorthData`), outside this folder.
- On Windows, some keys still sit where the Python version put them, one of them under the bare name `networth-app`. `secrets.ts` reads both places. Don't simplify it away.
- Text from banks and web pages is untrusted. The window inserts it as text, never as HTML, and only opens https links, in the browser.
- Code finds the prices on a page; the AI only labels them. Small models copied quotes and numbers badly when asked to extract.
- Prices go Tavily first, then a harness that searches the web itself, then no price. The user asked for this order. Cars and cards whose own source finds nothing go to the harness too.
- A harness is a program with a subscription that can search: Claude Code and Codex now, maybe more later. `HARNESSES` in `ai.ts` lists them. Ollama and the built-in model only read.
- A harness gives its own number, so it must link its pages and list the prices it saw in their own currency. The app converts those itself. An unsure answer, or one outside those prices, waits for the user's OK.
- Claude Code and Codex run without settings or API keys, in an empty temporary folder, because the pages they read are untrusted and the user wants their subscription used. They get no tools when reading, and only web tools when searching.
- Plaid is the main way to connect everything, because the user asked for it. The app still says that Desjardins tells members never to share
    their password. AccèsD files, SnapTrade and the Coinbase key stay as other ways. `money.netWorth` warns when one place comes in two ways.
- Plaid's `products` filters which institutions are offered. Keep it to transactions, with investments in `optional_products`.
- Accounts keep their own currency. Physical assets and history are stored in the display currency and converted when it changes.
- The packaged app has the Vulkan and CPU engines for the built-in model, not CUDA, to save 500 MB.
