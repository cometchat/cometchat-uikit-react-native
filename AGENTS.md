# CometChat UI Kit for React Native

This repository holds the CometChat React Native UI Kit, published to npm as
`@cometchat/chat-uikit-react-native` (source in `packages/ChatUiKit`), plus four sample apps in
`examples/`. App developers use the kit to add chat and calls to a React Native or Expo app.
`README.md` is for people who install the kit; this file is for coding agents and people who
change the kit.

Releases are published to this repository from CometChat's internal source. A change merged here
is overwritten by the next release unless a maintainer carries it upstream, so small fixes are
welcome as pull requests and larger changes should start with an issue.

## Commands
- Toolchain: Node.js 22.13 or higher (the sample apps declare `"node": ">=22.13.0"` in their
  `package.json`; the kit's own `package.json` has no `engines`).
- The kit has no committed lockfile and no `.nvmrc`. Run kit commands from `packages/ChatUiKit`:
  - `npm run typescript` (`tsc --noEmit`, strict mode, includes `src` only)
  - `npm run lint` (`eslint "**/*.{js,ts,tsx}"`, Prettier rule set to `error`)
  - `npm run format` (`prettier --write ./src/**/*.{ts,tsx}`)
  - `npm test` (`jest`, preset `react-native`). The repo currently contains no kit test files.
- Sample apps (`examples/SampleApp`, `SampleAppAI`, `SampleAppExpo`, `SampleAppWithPushNotifications`):
  `npm install`, then `npm start`, `npm run android`, `npm run ios` (the Expo app uses
  `expo start --dev-client`, `expo run:android`, `expo run:ios`). iOS also needs `pod install`
  in the app's `ios` folder. Each sample app's README has the details.
- Sample apps install the published kit from npm (for example `"@cometchat/chat-uikit-react-native": "^5.7.0"`),
  not the code in `packages/ChatUiKit`.
- CI: this public repository has no GitHub Actions workflows, so no automated check runs on a PR. Run
  `npm run typescript` and `npm run lint` in `packages/ChatUiKit` before opening one.
- `npm run release` (`release-it`) is the maintainers' release command. Do not run it.

## Layout
- `packages/ChatUiKit/src/index.ts`: the public API. Anything not exported there is internal.
- `packages/ChatUiKit/src/<CometChatComponent>/`: one folder per top-level component
  (`CometChatConversations`, `CometChatMessageList`, `CometChatMessageComposer`, ...), usually with an
  index file and a style file.
- `packages/ChatUiKit/src/shared/`: shared building blocks (`CometChatUiKit` init and login,
  `events`, `formatters`, `helper`, `offline`, `services`, `views`, `resources`).
- `packages/ChatUiKit/src/calls` and `packages/ChatUiKit/src/extensions`: calling and extension (polls, stickers, ...) components.
- `packages/ChatUiKit/src/theme`: `CometChatThemeProvider`, `useTheme` and the default theme.
- `packages/ChatUiKit/android`, `ios`, `react-native-cometchat-ui-kit.podspec`: native code (video).
- `examples/`: the four sample apps. `screenshots/`: images used by the READMEs.

## Conventions
- TypeScript with React function components and `StyleSheet`. Prettier (`packages/ChatUiKit/.prettierrc.json`):
  double quotes, semicolons, 2-space indent, print width 100, ES5 trailing commas.
- ESLint config lives in the `eslintConfig` block of `packages/ChatUiKit/package.json`
  (`@react-native-community` plus `prettier`).
- Styling goes through the theme (`CometChatThemeProvider` / `useTheme`), not hard-coded colours.
- Strings are localised: translation files are in `packages/ChatUiKit/src/shared/resources/CometChatLocalizeNew/resources/<lang>/translation.json`.
  Add new text to these files instead of hard-coding it; the folder has `en` plus 18 other languages.
- Commit messages follow Conventional Commits, `type(scope): summary`. `package.json` configures
  commitlint with `@commitlint/config-conventional`.
- Branch names are lowercase kebab-case with only hyphens as special characters:
  - CometChat team: `feature/<name>`, `docs/<name>`, `release/<version>`, `chore/<task>`, `hotfix/<issue>`
  - Community contributors: `fix/<description>`, `docs/<description>`, `community/<description>`

## Boundaries
- **Always:** run `npm run typescript` and `npm run lint` in `packages/ChatUiKit` before a PR and report
  the exit codes; keep the public API backwards compatible; take CometChat behaviour from the docs
  (https://www.cometchat.com/docs/ui-kit/react-native/overview) or the code, never from memory;
  when a command or path in this file changes, update this file in the same PR.
- **Ask first:** public API changes or breaking changes, new dependencies, version bumps, changes to
  `android/`, `ios/` or the podspec, and changes to how the sample apps take credentials.
- **Never:**
  - Commit App IDs, auth keys, REST keys or tokens. Sample app credentials go in
    `examples/<app>/src/utils/AppConstants.tsx` (`appId`, `authKey`, `region`) and are committed empty.
    Not enforced by a check.
  - Bump the version in `packages/ChatUiKit/package.json` or publish a release. Not enforced by a check;
    publishing is done by maintainers.
  - Commit with `--no-verify`. This repository defines no git hooks, so nothing enforces it.
  - Hand-edit generated output such as the compiled `lib` folder or native build folders; they are git-ignored.

## More context
- [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md), `packages/ChatUiKit/SECURITY.md`,
  `packages/ChatUiKit/SUPPORT.md`. There is no CHANGELOG.md in this repository.
- Docs for this kit: https://www.cometchat.com/docs/ui-kit/react-native/overview
- https://www.cometchat.com/docs/agent-skills lists the CometChat skills that help agents integrate the
  kit into an app; this file is about changing the kit itself.
