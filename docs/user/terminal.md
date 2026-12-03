# Terminal

Lathe includes integrated terminals running on the environment's host machine, with persistent scrollback across reconnects.

## Choose a shell

Set `LATHE_TERMINAL_SHELL` in the Lathe server's environment to an executable name or full path (no quotes or arguments) to override the platform default shell for new terminals. This does not affect agent commands or project setup/settle scripts.

Example for Git Bash on Windows (PowerShell, then fully quit and reopen Lathe):

```powershell
[Environment]::SetEnvironmentVariable('LATHE_TERMINAL_SHELL', 'C:\Program Files\Git\bin\bash.exe', 'User')
```

> Note: Use `bin\bash.exe`, not `git-bash.exe`. Remove with `$null` to restore the default.

## Scrollback and navigation

Each terminal retains up to **5,000 lines** and **8 MiB** of scrollback on the server.

| Action                     | macOS                              | Windows / Linux                            |
| -------------------------- | ---------------------------------- | ------------------------------------------ |
| Scroll page up/down        | `Shift+PageUp` / `Shift+PageDown`  | `Shift+PageUp` / `Shift+PageDown`          |
| Jump to start / latest     | `Cmd+Shift+Home` / `Cmd+Shift+End` | `Ctrl+Shift+Home` / `Ctrl+Shift+End`       |
| Select all retained output | `Cmd+A`                            | `Ctrl+Shift+A` (`Ctrl+A` stays shell home) |
| Next / previous terminal   | `Cmd+Shift+]` / `Cmd+Shift+[`      | `Ctrl+Alt+]` / `Ctrl+Alt+[`                |

On iOS/iPadOS, long-press the terminal to paste or choose **Select Text**.

## Sign in from a terminal

Commands that open a browser, such as `gh auth login`, `codex login`, or `claude auth login`, run on the environment, where there is no browser to open. When one asks for a browser, Lathe shows a banner above that terminal with the link instead. Choose **Open** to open it on the device you are using, or **Copy** it into another browser.

Sign-ins that finish on a `127.0.0.1` or `localhost` page return to the command's own listener on the environment, which your browser cannot reach from another device:

- **Desktop app**: Nothing more is needed. While the banner is showing, Lathe stands in for that listener on your computer, so the sign-in can end in the in-app browser or the one **Open** or **Copy link** took you to. The final page confirms the result is on its way, and the command continues. If the command's port is already in use on your computer, the banner falls back to the return URL field.
- **Web browser or mobile**: The final page does not load. Copy its full address, including everything after `?`, into the banner's return URL field and choose **Continue**. Some sign-ins, such as `az login`, post their result to that page instead of putting it in the address, so there is nothing to copy; the banner says so. Open the link from the desktop app instead, or use the command's device-code option (for example `az login --use-device-code`).

Device-code sign-ins finish on the provider's website and need nothing pasted; watch the terminal output to confirm the command finished. Dismissing the banner drops the link; run the command again to get a new one. A link is valid for five minutes.

## fish shell

Lathe launches `fish` with `no-query-term` to avoid startup delays, which overrides universal `fish_features`. To keep custom flags or re-enable `query-term`, export `fish_features` in the environment that launches Lathe.
