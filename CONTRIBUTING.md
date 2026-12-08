# Contributing to CometChat UI Kit for React Native

Thank you for your interest in contributing to the CometChat React Native UI Kit. Bug reports, fixes and
documentation improvements all help.

Releases are published to this repository from CometChat's internal source.
A change merged here is overwritten by the next release unless a maintainer carries it upstream. Small
fixes are welcome as pull requests; for anything larger, please open an issue first so we can agree the
approach before you write the code.

## Reporting issues

Open an issue at https://github.com/cometchat/cometchat-uikit-react-native/issues and include:

- The kit version (`@cometchat/chat-uikit-react-native` in your `package.json`) and the CometChat chat SDK version
- Platform and OS version (iOS or Android, device or emulator), and whether you use React Native CLI or Expo
- The React Native version
- Steps to reproduce, expected behaviour and actual behaviour
- Relevant logs or a screenshot, with App IDs, Auth Keys, REST API keys, auth tokens and user data removed

To report a security vulnerability, follow [packages/ChatUiKit/SECURITY.md](packages/ChatUiKit/SECURITY.md)
(email security@cometchat.com). Never open a public issue for a security report.

## Submitting changes

1. Fork this repository.
2. Create a branch from `v5`, the default branch, using the [branch naming](#branch-naming) rules below.
3. Make your change in `packages/ChatUiKit` (the kit) or `examples/` (the sample apps).
4. Run the checks from `packages/ChatUiKit`: `npm run typescript` and `npm run lint`. Fix anything they report.
5. Commit with a clear message in [Conventional Commits](https://www.conventionalcommits.org/) form,
   `type(scope): summary`, for example `fix(message-list): keep scroll position when a message is deleted`.
6. Push the branch to your fork.
7. Open a pull request against `v5`.

## Branch naming

- CometChat team: `feature/<name>`, `docs/<name>`, `release/<version>`, `chore/<task>`, `hotfix/<issue>`
- Community contributors: `fix/<description>`, `docs/<description>`, `community/<description>`

`feature/`, `release/`, `chore/` and `hotfix/` branches are for CometChat organization members.
Use lowercase kebab-case with no special characters except hyphens.
Examples: `fix/composer-crash-on-empty-input`, `docs/clarify-expo-setup`, `community/add-hungarian-strings`.

## Pull request checklist

- [ ] `npm run typescript` and `npm run lint` pass in `packages/ChatUiKit`
- [ ] Tests are added or updated where the change can be tested
- [ ] The README or the docs are updated if behaviour changed
- [ ] No App ID, auth key, REST key or token is in the diff
- [ ] The description says what changed, why, and how you tested it

This repository does not keep a CHANGELOG.md.

## Using an AI coding agent?

[AGENTS.md](AGENTS.md) has the commands and rules for this repository. Claude Code, Codex, Cursor, GitHub
Copilot and Gemini CLI read it.

## License

By contributing, you agree that your contributions are licensed under the same terms as this kit, set out in
[packages/ChatUiKit/LICENSE.md](packages/ChatUiKit/LICENSE.md).

## Questions?

Open an issue, or see https://www.cometchat.com/docs.
