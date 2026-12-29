# Third-party notices

The optional offline behavior test uses [xqy2006/ModelTrace](https://github.com/xqy2006/ModelTrace/tree/9dfc8ae9e6a162b5a7f27e088bf7db7e2ecca6ab) under its [MIT license](vendor/modeltrace/LICENSE), copyright 2026 xqy2006. The license appears in the lab and in the distributed archives.

The unmodified upstream files in `vendor/modeltrace` correspond to `static/challenge-browser.js`, `static/fingerprint-core.js`, `data/unified_bank.json` and `LICENSE`. The reference bank was built on 2026-12-23 and includes 23 candidates. The build checks each file against its pinned Git blob ID. Changes to these files should be reviewed alongside the license and scoring tests.

The SaysWho monitor, Windows companion, interface and integration code are original. Public community projects and reports are cited in [research notes](docs/EVIDENCE.md). Their code and fixtures are not included in the distributed monitor.

Build-only dependencies are listed in `package-lock.json` and the Windows project. The browser and desktop monitor use platform APIs and system fonts. No third-party fonts or network-hosted assets ship with SaysWho.
