# Power Pages Helper

Set of commands to simplify work with [Power Platform CLI](https://learn.microsoft.com/power-platform/developer/cli/reference/pages) for Power Pages.

## Usage

Open the Command Palette (`Ctrl+Shift+P`) and type **Portal Helper**. Commands pick folders, websites and auth profiles from lists, and run the matching `pac` command in the **Power Pages Helper** terminal so you can follow its output.

When the terminal's shell supports VS Code shell integration (PowerShell, bash, zsh, fish; not cmd.exe), the extension also waits for each command and reports the result:

- a notification when the command finishes, with how long it took, or the error `pac` printed;
- when `pac` says the site uses the other data model, the version is saved for the site and you can **Retry** with the right `--modelVersion`;
- when there's no auth profile, a shortcut to create or switch one.

- **Folders**: pick a workspace folder, browse, or type an absolute path.
- **Websites**: chosen from `pac pages list` for the active auth profile, or typed as an ID.
- **Downloaded sites and code-site projects**: found automatically when the workspace folder (or one of its immediate subfolders) contains `website.yml`, or is a code-site project with `powerpages.config.json` or `.powerpages-site`. Opening the parent folder that `pac` downloads into is recommended, because `pac pages download` replaces the site folder (including any `.vscode` folder inside it).

## Requirements

[Power Platform CLI](https://aka.ms/PowerAppsCLI) (`pac`). The CLI bundled with the [Power Platform Tools](https://marketplace.visualstudio.com/items?itemName=microsoft-IsvExpTools.powerplatform-vscode) extension is detected automatically.

## Commands

| Command | Description |
| ------- | ----------- |
| List Portals | `pac pages list` for the current environment |
| Download Portal | Download a website into a chosen folder (entities, data model, overwrite). Code sites (SPA) are downloaded with `download-code-site` automatically |
| Download Latest | Re-download the site in the workspace, using its `website.yml`. For a code-site project, re-downloads `.powerpages-site` with `download-code-site` after a confirmation |
| Upload Portal | Upload a site (deployment profile, data model, changed or all content) |
| Upload Current Portal | Upload the site in the workspace without prompts (with several sites, the one containing the file you're editing). A code-site project is uploaded with `upload-code-site --rootPath`, using its `powerpages.config.json` |
| Set Data Model Version | Choose Enhanced (2) or Standard (1) for a downloaded site |
| Migrate Data Model | Migrate to the Enhanced Data Model, check status, reset or revert |
| Migrate to Bootstrap 5 | `pac pages bootstrap-migrate` for a site |
| Clone Portal | `pac pages clone` a site into a new folder |
| Download Code Site | `pac pages download-code-site`. Regular (non-SPA) sites are downloaded with Download Portal automatically |
| Upload Code Site | `pac pages upload-code-site` |
| Create Deployment Profile | Create `deployment-profiles/<name>.deployment.yml` in a site |
| List Auth Profiles | `pac auth list` |
| Show Active Auth Profile | `pac auth who` |
| Create New Auth Profile | `pac auth create` with an optional environment and name |
| Switch Auth Profile | Pick a profile and `pac auth select` it |
| Delete Auth Profile | Pick a profile and `pac auth delete` it, after confirmation |

### Context menu commands

On `.webpage.yml`, `.basicform.yml` and `.advancedformstep.yml` files in the Explorer:

| Command | Description |
| ------- | ----------- |
| Create Custom JS | Creates and opens the `.custom_javascript.js` file for the record |
| Create Custom CSS | Creates and opens the `.custom_css.css` file for the record |

### Keyboard shortcuts

| Command | Shortcut |
| ------- | -------- |
| Upload Portal | `Ctrl+U, Ctrl+P` |
| Upload Current Portal | `Ctrl+U, Ctrl+C` |
| List Portals | `Ctrl+L, Ctrl+P` |
| Download Portal | `Ctrl+D, Ctrl+P` |
| Download Latest | `Ctrl+D, Ctrl+L` |

## Data model version

Every download and upload passes `--modelVersion`, and the extension works out the right value for you:

1. **Detected**: the first time a site is used in a VS Code session, the extension runs `pac pages list --verbose`, which reports the data model of each active site. The result is saved for that website ID, and you get a notification when it differs from what was used before (for example a Standard Data Model site, or a site that was migrated).
2. **Saved**: the version saved for the website ID: detected earlier, picked in **Download Portal** or **Upload Portal**, set with **Set Data Model Version**, or changed by **Migrate Data Model**. It is stored by the extension, so re-downloading the site doesn't lose it.
3. **Default**: the `portalHelper.modelVersion` setting (default `2`, Enhanced Data Model).

The downloaded files look the same for both data models, so detection needs the site to be active in the environment of the current auth profile (or `portalHelper.environment`). For inactive sites, or when `pac` can't be reached, the saved or default version is used. Pickers mark the preselected version as *detected*, *saved* or *default*. Turn detection off with `portalHelper.detectModelVersion`.

## Upload environment check

Off by default, so the usual download, change, upload loop has no extra step or delay. Turn it on with `portalHelper.confirmUploadEnvironment` if you also upload to test or production environments:

- `whenChanged`: before an upload, the target environment is read from `portalHelper.environment` or the active auth profile (`pac auth list`, a few seconds). `pac` keeps a `<host>-manifest.yml` in the site's `.portalconfig` folder for every environment it synced the folder with; if the target is the environment of the newest one (the one the folder was last downloaded from or uploaded to), the upload goes ahead without asking. Otherwise you're asked to confirm.
- `always`: confirm every upload.

The prompt shows the environment, the auth profile, its type, which environment the folder was last synced with (or that it was never synced with this one), and whether the site already exists there (uploading creates it otherwise). **Switch Auth Profile** is one click away. If the target can't be determined, you're asked whether to upload anyway. The check only runs `pac` commands and reads the site folder; it doesn't read `pac`'s own configuration files.

## Settings

| Setting | Description |
| ------- | ----------- |
| `portalHelper.modelVersion` | Default data model version for sites without a saved version (`2` Enhanced, `1` Standard) |
| `portalHelper.confirmUploadEnvironment` | Opt-in check of the target environment before uploading: `never` (default), `whenChanged` or `always` |
| `portalHelper.detectModelVersion` | Detect each site's data model with `pac pages list --verbose` (default on) |
| `portalHelper.environment` | Optional `--environment` (ID or URL) for list, download, download-code-site, upload and migrate-datamodel. `upload-code-site`, `clone` and `bootstrap-migrate` have no such option and always use the active auth profile. Empty uses the active auth profile |
| `portalHelper.pacPath` | Command or full path used to read `pac pages list` / `pac auth list` for the pickers |
| `portalHelper.downloadPortal.skipIncludedEntities` | Skip the Included Entities step in Download Portal |
| `portalHelper.downloadPortal.skipExcludedEntities` | Skip the Excluded Entities step in Download Portal |
| `portalHelper.downloadLatest.includeEntities` | Comma separated entities to include in Download Latest |
| `portalHelper.downloadLatest.excludeEntities` | Comma separated entities to exclude in Download Latest |

Keep these in **User** settings: workspace settings inside a site folder are removed when the site is downloaded again.

## Features

1. List Portals

    ![List-Portals](https://github.com/OOlashyn/portal-helper-vscode/blob/master/assets/list-portals.gif?raw=true)

2. Upload Portal

    ![Upload-Portal](https://github.com/OOlashyn/portal-helper-vscode/blob/master/assets/upload-portal.gif?raw=true)

3. Upload Current Portal

    ![Upload-Current-Portal](https://github.com/OOlashyn/portal-helper-vscode/blob/master/assets/upload-current-portal.gif?raw=true)

4. Download Portal

    ![Download-Portal](https://github.com/OOlashyn/portal-helper-vscode/blob/master/assets/download-portal.gif?raw=true)

5. Download Latest

    ![Download-Latest](https://github.com/OOlashyn/portal-helper-vscode/blob/master/assets/download-latest.gif?raw=true)

6. Create Custom JS and Create Custom CSS

    ![Custom-CSS](https://github.com/OOlashyn/portal-helper-vscode/blob/master/assets/custom-css.gif?raw=true)

## Development

```bash
npm ci
npm run lint
npm test          # unit tests for command builders and pac output parsers
npm run compile   # type-check and bundle to dist/
npm run package   # build a .vsix
```

Press `F5` to launch the extension in a development host. Releases are published by pushing a `v<version>` tag that matches `package.json`.

## Contributing

Found a bug or have a feature request? Create an issue or pull request on [GitHub](https://github.com/OOlashyn/portal-helper-vscode).

## License

This software is released under the [MIT License](http://www.opensource.org/licenses/mit-license.php).
