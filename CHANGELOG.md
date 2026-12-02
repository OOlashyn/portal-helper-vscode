# Change Log

All notable changes to the Power Pages Helper extension will be documented in this file.

## [2.0.0]

### Breaking

- The default data model is now Enhanced (`--modelVersion 2`). Active Standard Data Model sites are detected and switched automatically. For inactive sites, run **Set Data Model Version** once per site, or set `portalHelper.modelVersion` to `1`.
- `portalHelper.downloadLatest.modelVersion` is deprecated in favour of `portalHelper.modelVersion` (the old value is still read when the new one isn't set).
- Requires VS Code 1.93 or later (terminal shell integration API).
- Releases are published from `v*` tags instead of every push to `master`.

### Fixed

- Upload Portal and Migrate to Bootstrap 5 no longer reject every path except `c` for current folder.
- Download no longer passes `-o true`: `--overwrite` is a switch.
- Typing `c` (or `C`) as a path no longer creates a folder named `c` ([#8](https://github.com/OOlashyn/portal-helper-vscode/issues/8)): folders are now picked from the workspace, browsed or typed as absolute paths.
- Upload Current Portal now passes the data model version ([#8](https://github.com/OOlashyn/portal-helper-vscode/issues/8)).
- Commands work again after the extension's terminal is closed.
- Download Latest and Create Custom JS/CSS work on macOS and Linux.
- The entity picker no longer leaves the command waiting when it is dismissed.
- `pac auth create` uses `--environment` instead of the deprecated `--url`.

### Added

- Opt-in upload environment check (`portalHelper.confirmUploadEnvironment`, off by default): `whenChanged` confirms the target environment (from `portalHelper.environment` or the active auth profile) unless it is the environment the site folder was last synced with, according to pac's `.portalconfig` manifests; `always` confirms every upload. The prompt says whether the site exists there and offers Switch Auth Profile. If the target can't be determined, it asks before going ahead instead of skipping the check.
- Command results: with shell integration, the extension waits for each `pac` command and shows a success notification with its duration, or the error. A wrong data model error saves the right version for the site and offers to retry with it. A missing auth profile offers Create or Switch Auth Profile.
- Website picker from `pac pages list`, and auth profile picker from `pac auth list`, with manual entry as a fallback.
- Data model detection: each site's data model is read from `pac pages list --verbose` once per session, saved per website ID, and used by Download Latest, Upload Portal, Upload Current Portal and Set Data Model Version. A notification tells you when it changes. Can be turned off with `portalHelper.detectModelVersion`.
- Data model version remembered per website ID, so it survives re-downloading the site.
- The website picker shows each site's data model, whether it's a code site, and whether it's inactive.
- Code-site projects (`powerpages.config.json` and/or `.powerpages-site`) are recognised: Upload Portal and Upload Current Portal run `upload-code-site --rootPath` (checking that the build output exists first), Download Latest runs `download-code-site` after a confirmation that warns when pac would write to a differently named folder, and Upload Code Site uses the same checks (valid `powerpages.config.json`, build output present, opt-in environment check), only asks for the build folder and name when there's no config, and redirects design studio folders to Upload Portal.
- Download Portal and Download Code Site pick the right `pac` command for the selected site: a code site (SPA) chosen in Download Portal uses `download-code-site`, and a regular site chosen in Download Code Site uses `download`. Both `pac` commands accept either kind of site but then write the wrong folder layout.
- Site discovery in the workspace folder or its immediate subfolders, with a picker when several sites are found.
- New commands: Set Data Model Version, Migrate Data Model, Clone Portal, Download Code Site, Upload Code Site, Show Active Auth Profile.
- Upload Portal: choose to upload changed content or all content (`--forceUploadAll`).
- `portalHelper.environment` setting for `--environment` (used by list, download, download-code-site, upload and migrate-datamodel; `upload-code-site`, `clone` and `bootstrap-migrate` have no such option and use the active auth profile) and `portalHelper.pacPath` setting.
- With several sites in the workspace, Upload Current Portal uploads the one containing the file you're editing; other site pickers list that site first.
- Create Auth Profile accepts an optional profile name. Delete Auth Profile asks for confirmation.
- Create Custom JS/CSS and Create Deployment Profile open the new file and never overwrite an existing one.
- Input validation for website IDs, and every value placed in a terminal command (typed, browsed, workspace folder or setting) is checked for characters that would break quoting or be expanded by the shell (`"`, `` ` ``, `$`).
- `pac` installed as a `.cmd`/`.bat` shim is supported for the pickers and checks (run through cmd.exe).

### Changed

- The extension is bundled with esbuild and activates only when one of its commands runs.
- Upgraded tooling: TypeScript 5.9, ESLint 10 flat config, `@vscode/vsce`, Node 22 in CI.
- Unit tests for the command builders and the `pac` output parsers; CI runs lint, type-check, tests and packaging on Windows and Linux for every pull request.

## [1.4.1]

### Changed

- Switch powerpages to pages in CLI commands

## [1.4.0]

### Changed

- Renamed extension to Power Pages Helper
- Switch paportal to powerpages in CLI commands
- Now "Download Portal" supports modedVersion parameter

### Added

- New command Migrate to Bootstrap 5 - converts existing portal to Bootstrap 5 (creates new folder with updated portal)
- New setting Download Latest Model Version - Allows to specify version of the model to download (1 or 2) to support Enhanced Data Model
- New setting Download Portal Skip Included Entities - Allows you to skip Included Entities option in the Download Portal command
- New setting Download Portal Skip Excluded Entities - Allows you to skip Excluded Entities option in the Download Portal command

## [1.3.0]

### Changed

- Now "Download Portal" supports includeEntities and excludeEntities parameters

### Added

- New settings for Download Latest command - Include Entities and Exclude Entities

## [1.2.0] - 2021-09-29

### Changed

- Now "Upload Portal" supports deploymentProfile parameter

### Added

- New command - "Create Deployment Profile" - allows to create new deployment profile

## [1.1.0] - 2021-05-17

### Changed

- Now "Download Latest" will use current parent folder and website id from website.yml so you don't need to type folder path and portal id

## [1.0.3] - 2021-05-05

### Added

- New command - "Download Latest" - allows to download latest changes to the portal + save portal id and folder path to reuse later
- New keybinding for Download Latest command - CTRL+D, CTRL+L
- New Explorer context menu command - "Create Custom JS" - allows to create custom js file for webpages, basic forms and advance form steps
- New Explorer context menu command - "Create Custom CSS" - allows to create custom js file for webpages, basic forms and advance form steps

### Changed

- Commands now support local folder path that contain white spaces
- Uploaded bigger icon

## [1.0.2] - 2021-05-02

### Changed

- Fix README to include relevant description

## [1.0.1] - 2021-05-01

### Added

- Keybindings for Portal commands
- New commad - Upload Current Portal

### Changed

- Updated icon

## [1.0.0] - 2021-05-01

### Added

- Initial release
