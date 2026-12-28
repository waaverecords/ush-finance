# Ush Finance

A private app that adds up what you own and owe. It runs on your own computer.

## Install

Run `dist\Ush-Finance-Setup.exe`. It installs for you only, opens the app, and adds a desktop shortcut.
Windows may warn you, because the file isn't signed: choose More info, then Run anyway.

If the file isn't there, or after changing the code, install [Node.js](https://nodejs.org) 22 or newer and run `npm install`, then `npm run dist` in this folder.
To look around with made-up numbers, run `npm run demo`.

## When your banks are contacted

Your numbers are saved on your computer, and opening the app only reads those. Plaid is contacted when you press **Refresh** or connect an account.
You can turn on a daily refresh in **Settings**; it is off at first.

Activity shows the authorization date when Plaid supplies it. Otherwise it shows the posting date. Cash flow uses posting dates. The first refresh after this upgrade also checks available Plaid history for older purchase dates.

## Prices of your physical assets

While it's open, the app looks up used prices when they get old: every 30 days unless you choose otherwise.
In **Settings** you can change that, give a category its own number of days or its own discount on asking prices, or turn this off.

- Pokémon cards you pick from the list use TCGplayer or Cardmarket prices, for ungraded near mint cards.
- Cars use dealer listings in Canada or the US if you add a MarketCheck key.
- Everything else uses a Tavily key and an AI that reads the pages. The app uses the first one it finds:
    1. your Claude Code subscription
    2. your Codex subscription
    3. Ollama
    4. a model that the app downloads and runs itself, sized for your graphics card

    You can pick one yourself on the **Connections** page.
- A price from these pages is saved only when at least 3 used prices from 2 pages are found.
- When too few are found, or there is no Tavily key, Claude Code or Codex searches the web itself and estimates the price. It works in your country, region and currency.
    This also covers cars and cards whose own source finds nothing. If you picked one of the two, only that one is asked. If you picked a local model, it still reads pages, but it can't search, so Claude Code or Codex does this part.
    Without either, the old value stays.
- A price that is far from your old value waits for your OK. So do estimates the AI isn't sure of, and all prices from the smallest local model. An AI estimate also waits when it doesn't fit the prices it was based on, once the app converts them to your currency.

## Ask Claude about your money (MCP)

On the **Connections** page, choose **Show the setup**. It gives you what to paste in the Claude desktop app, or one command for Claude Code.
Claude can then query your net worth, accounts, holdings, transactions, cash flow, goals, physical assets and connections, and run projections.
It can also add and delete physical assets and goals. A delete can't be undone.
The Ush Finance window doesn't need to be open.

## Where things are kept

- Ush Finance uses `ush-finance-data/ush-finance.db` in your home folder. If it is absent, the app can still open `NetWorthData/networth.db`. The app encrypts the database on first open. Close older versions and back up the folder securely before upgrading.
- Back up the database and keep access to the original system password store. The database file alone cannot be restored without its key. Older plaintext copies remain unencrypted.
- Your keys: your computer's password store (Credential Manager or Keychain).
- Price searches send the item's name and details to the price sources. With Claude Code or Codex, the text of the price pages goes there too and counts toward your plan. When one of them searches by itself, it also gets your country, region and currency. Balances are never part of it.
- If you connect Claude, what it reads is sent to Anthropic so it can answer you.

## Limits to know

- Nothing happens while the app is closed. **Start quietly with my computer** in Settings keeps it next to the clock.
- Projections are estimates, not financial advice.
