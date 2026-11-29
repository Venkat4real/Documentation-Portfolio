---
layout: docs
title: Vale 
description:
category: Documentation tools
---

# Vale

Vale is a command-line prose linter that checks writing against style rules. In this repository, Vale runs as a required check in GitHub Actions. When Users open or update a pull request, the Grammar Check workflow lints the `docs` directory, and the pull request can't be merged until the check passes.

To avoid a failed check, run Vale locally before you commit, fix the findings, and then commit and push.

> **Note:** Vale applies the rules that each repository enables. It catches style, terminology, and spelling issues, but it doesn't replace a human review. For more information, see the [Vale documentation](https://vale.sh/docs/).

## Configuring Vale

Follow these steps to set up the vale in Your repository.

### Create the configuration file

Create a file named `.vale.ini` in the repository root and use the following configuration:

```ini
StylesPath = .vale/styles
MinAlertLevel = warning
Vocab = FriedNotes

[*.md]
BasedOnStyles = Vale, Google
# File names such as Prompt_Library in generated release notes.
TokenIgnores = (\w+_\w+)

# The blog is written in the author's own voice.
[docs/blog.md]
Google.FirstPerson = NO
```
The above code is explained below:

- `StylesPath`: use this to set the folder where Vale looks for styles and vocabularies.
- `MinAlertLevel`: use this to choose which findings Vale shows. Vale hides any finding below the level you set. Vale has three levels, from lowest to highest: `suggestion`, `warning`, and `error`. For example, `warning` hides suggestions and shows only warnings and errors. If you don't set it, the default is `suggestion`.
- `Vocab`: use this to name the folder in `.vale/styles/config/vocabularies/` that holds your project's word lists. Vale accepts the words in `accept.txt` and always flags the words in `reject.txt`.
- `[*.md]`: use this to apply the settings below it to all Markdown files.
- `BasedOnStyles`: use this to enable styles. Here, it enables the built-in `Vale` style and the `Google` style.
- `TokenIgnores`: use this to skip text that matches a regular expression. Here, `(\w+_\w+)` skips words joined by underscores, such as file names. For example:

  - In the following sentence, Vale skips `open_AI` and checks the rest of the words:

    ```text
    Install the Open_AI package before you run the script.
    ```

    Vale doesn't flag `Open_AI` even if you meant to write OpenAI.


  To skip more patterns, separate them with a comma. For example, `TokenIgnores = (\w+_\w+), (v\d+\.\d+\.\d+)` also skips version numbers such as `v2.1.2`.
- `[docs/blog.md]`: use this to override settings for one file. Here, `Google.FirstPerson = NO` turns off the first-person rule for the blog.

### Add the style packages

Vale needs the Google style files in the `StylesPath` folder. This repository commits them in `.vale/styles/Google`, so they're available as soon as you clone the repository and in CI.

To download the style instead of committing it, add a `Packages` line to the top of `.vale.ini`, and then run `vale sync` from the repository root:

```ini
StylesPath = .vale/styles
Packages = Google
```

### Add a project vocabulary

A vocabulary lists terms that Vale accepts, such as product names. Create the file `.vale/styles/config/vocabularies/FriedNotes/accept.txt`, and add one term per line:

```text
Ollama
Redoc
GitHub
[Cc]onfig
```

The folder name must match the `Vocab` value in `.vale.ini`. Each line is a case-sensitive regular expression, so `[Cc]onfig` accepts both `Config` and `config`. To reject a term, add it to a `reject.txt` file in the same folder.

### Add the GitHub Actions workflow

To run Vale on every pull request, create `.github/workflows/grammer-bot.yml`:

```yaml
name: Grammar Check
on:
  pull_request:
    types: [opened, synchronize, edited]

  workflow_dispatch:

jobs:
  vale:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: errata-ai/vale-action@v2.1.2
        with:
          files: docs
          fail_on_error: true
```

The workflow runs when a pull request is opened or updated, and you can also start it manually from the **Actions** tab. It doesn't run on branch pushes alone. The `files` setting limits the check to the `docs` directory. With `fail_on_error: true`, the check fails when Vale reports an error-level finding. Warnings appear as annotations but don't fail the check.

### Require the check before merging

To block merges until the check passes, add a branch protection rule:

1. In the repository on GitHub, go to **Settings** > **Branches**.
2. Add or edit the rule for the `main` branch.
3. Select **Require status checks to pass before merging**.
4. Search for and select the **vale** check from the Grammar Check workflow.
5. Save the rule.

The check appears in the search only after the workflow has run at least once.

## 1. Install Vale

Install Vale with your operating system's package manager, or follow the [official installation instructions](https://vale.sh/docs/install). For example:

```bash
# macOS with Homebrew
brew install vale

# Windows with Chocolatey
choco install vale

# Debian or Ubuntu (if Vale is available in your configured package sources)
sudo apt install vale
```

Open a new terminal if needed, and then confirm that Vale is installed:

```bash
vale --version
```

## 2. Open a terminal at the repository root

Vale reads its settings from `.vale.ini`, so run commands from the root of your clone, where that file is located:

```bash
cd path/to/Documentation-Portfolio
```

If you're following this guide in another repository, use that repository's root directory instead.

## 3. Sync the configured styles

Run this command after you install Vale, and again whenever the repository changes its style configuration:

```bash
vale sync
```

This command downloads the style packages that the project uses. It requires an internet connection.

## 4. Run Vale on your changes

To check a single file, pass its path:

```bash
vale docs/your-file.md
```

To check all Markdown files in the `docs` directory, which is what the CI check covers, run:

```bash
vale docs
```

For each finding, Vale prints the file name, line and column, a message, and the rule that produced it. For example:

```text
docs/example.md:12:8: Use 'sign in' instead of 'login'. Google.Words
```

In this example, `Google.Words` is the rule.

![Example Vale output in the terminal](assets/images/vale-results.png)

*Example Vale output*

## 5. Fix the findings

Vale suggestions are guidance, not automatic edits. For each finding, use the reported file, line, and rule to find the sentence, and then read it in context:

- If the suggestion fits, revise the text.
- If the suggestion would make accurate technical content wrong, keep the content.
- If Vale flags a valid project term, propose adding it to the project vocabulary instead of rewording around it.

Run Vale again until the file has no error-level findings:

```bash
vale docs/your-file.md
```

If a finding remains unresolved, explain why in your pull request so reviewers can assess it.

## 6. Commit your changes and open a pull request

Create a branch, review your changes, and then commit and push them:

```bash
git switch -c docs/your-change
git diff
git status
git add docs/your-file.md
git commit -m "docs: describe your change"
git push -u origin docs/your-change
```

Replace `docs/your-file.md` and `docs/your-change` with your file path and branch name. Then open a pull request from your branch. The Grammar Check workflow runs automatically and its result appears in the pull request's checks.

## 7. If the Grammar Check fails

1. In the pull request, open the **Checks** tab and select the failed **Grammar Check** workflow.
2. Review the Vale annotations or log to find the file, line, and rule.
3. Fix the text locally and run Vale again.
4. Commit and push the fix to the same branch. The updated pull request runs the check again.

After the required checks pass and the review requirements are met, select **Merge pull request**.

## Troubleshooting

### `vale` is not recognized or not found

The installation directory might not be on your `PATH`, or the terminal might need to be restarted. Verify the installation, and then run `vale --version` again.

### Vale can't find a style

Run `vale sync` from the repository root, and then rerun the check. Confirm that `.vale.ini` is present and that you're in the correct repository.

### A correct term is flagged

Vale doesn't recognize every product name, acronym, or project-specific term. If the term is valid and should be accepted consistently, propose adding it to the project vocabulary rather than ignoring the finding.

## Further reading

- [Vale documentation](https://vale.sh/docs/)
- [Vale installation instructions](https://vale.sh/docs/install)
- [Google Developer Documentation Style Guide](https://developers.google.com/style)