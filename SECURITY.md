# Security policy

AI Bubble Watch is a static dashboard on GitHub Pages, fed by data files that scheduled runs commit to this repository. It has no accounts, no forms and no server of its own.

## Reporting a problem

Report it privately. Open the repository's **Security** tab and choose **Report a vulnerability**, or go straight to https://github.com/abhinav777/ai-bubble-watch/security/advisories/new. Please do not open a public issue for a security problem.

Say what you found, where it is (a file, a page address, a data field), how to reproduce it, and what it would let someone do.

This is a one-person project. Reports are read by the maintainer, normally within a week. A confirmed problem is fixed on `main`, which is the only supported version, and you are credited with the fix unless you would rather not be. There is no bounty.

## What counts

- A way to make the dashboard pages run a script or load outside content through a value in the data files.
- A way for content that a scheduled run reads, such as a web page, a filing or a search result, to make the run change the data, the rules, its own instructions or the workflows, or to publish something it should not.
- A credential or other secret in the repository or in its history.
- A weakness in the GitHub Actions workflow that lets someone outside run code or write to the repository.

## What does not

- A reading you think is wrong, stale or badly sourced. That is a question about the data: open an ordinary issue and give the source.
- A problem in GitHub, in a site the runs read, or in another service. Report it to its owner.
